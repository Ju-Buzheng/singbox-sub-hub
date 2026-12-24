//! Proxy URI parsers: ss (SIP002 + legacy), vmess, vless, trojan, hysteria2/hy2.

use anyhow::{anyhow, Result};
use serde_json::{json, Map, Value};
use std::collections::HashMap;

use super::b64_decode_string;

/// Percent-decode a URI component; '+' stays literal (only query strings use '+' as space).
fn decode_component(s: &str) -> String {
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(b) = u8::from_str_radix(&s[i + 1..i + 3], 16) {
                out.push(b);
                i += 3;
                continue;
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn query_map(q: &str) -> HashMap<String, String> {
    form_urlencoded::parse(q.as_bytes())
        .map(|(k, v)| (k.into_owned(), v.into_owned()))
        .collect()
}

fn split_fragment(input: &str) -> (&str, String) {
    match input.split_once('#') {
        Some((body, frag)) => (body, decode_component(frag)),
        None => (input, String::new()),
    }
}

fn host_port(s: &str) -> Result<(String, u16)> {
    let s = s.trim_end_matches('/');
    // IPv6 literal: [::1]:443
    if let Some(rest) = s.strip_prefix('[') {
        let (host, tail) = rest
            .split_once(']')
            .ok_or_else(|| anyhow!("invalid IPv6 host: {s}"))?;
        let port = tail
            .strip_prefix(':')
            .ok_or_else(|| anyhow!("missing port: {s}"))?;
        return Ok((host.to_string(), port.parse()?));
    }
    let (host, port) = s
        .rsplit_once(':')
        .ok_or_else(|| anyhow!("missing port: {s}"))?;
    if host.is_empty() {
        return Err(anyhow!("empty host: {s}"));
    }
    Ok((decode_component(host), port.parse()?))
}

fn fallback_tag(server: &str, port: u16) -> String {
    format!("{server}:{port}")
}

/// Build a sing-box TLS object from URI query parameters (vless/trojan/hy2 style).
fn tls_from_query(q: &HashMap<String, String>, default_sni: &str, force: bool) -> Option<Value> {
    let security = q.get("security").map(String::as_str).unwrap_or("");
    let is_tls = force || security == "tls" || security == "reality" || q.contains_key("sni");
    if !is_tls && security != "reality" {
        return None;
    }
    let mut tls = Map::new();
    tls.insert("enabled".into(), json!(true));
    let sni = q
        .get("sni")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| default_sni.to_string());
    if !sni.is_empty() {
        tls.insert("server_name".into(), json!(sni));
    }
    if q.get("insecure").map(String::as_str) == Some("1")
        || q.get("allowInsecure").map(String::as_str) == Some("1")
    {
        tls.insert("insecure".into(), json!(true));
    }
    if let Some(alpn) = q.get("alpn").filter(|s| !s.is_empty()) {
        tls.insert(
            "alpn".into(),
            json!(alpn.split(',').map(str::trim).collect::<Vec<_>>()),
        );
    }
    let fp = q.get("fp").filter(|s| !s.is_empty());
    if security == "reality" {
        let pbk = q.get("pbk").filter(|s| !s.is_empty());
        if let Some(pbk) = pbk {
            let mut reality = Map::new();
            reality.insert("enabled".into(), json!(true));
            reality.insert("public_key".into(), json!(pbk));
            if let Some(sid) = q.get("sid") {
                reality.insert("short_id".into(), json!(sid));
            }
            tls.insert("reality".into(), Value::Object(reality));
            tls.insert(
                "utls".into(),
                json!({"enabled": true, "fingerprint": fp.map(String::as_str).unwrap_or("chrome")}),
            );
        }
    } else if let Some(fp) = fp {
        tls.insert("utls".into(), json!({"enabled": true, "fingerprint": fp}));
    }
    Some(Value::Object(tls))
}

/// Build a sing-box transport object from URI query parameters.
fn transport_from_query(q: &HashMap<String, String>) -> Option<Value> {
    let net = q.get("type").map(String::as_str).unwrap_or("tcp");
    let path = q
        .get("path")
        .filter(|s| !s.is_empty())
        .map(|s| decode_component(s));
    let host = q
        .get("host")
        .filter(|s| !s.is_empty())
        .map(|s| decode_component(s));
    match net {
        "ws" | "websocket" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("ws"));
            if let Some(p) = path {
                t.insert("path".into(), json!(p));
            }
            if let Some(h) = host {
                t.insert("headers".into(), json!({"Host": h}));
            }
            Some(Value::Object(t))
        }
        "grpc" => {
            let service = q
                .get("serviceName")
                .filter(|s| !s.is_empty())
                .cloned()
                .or(path)
                .unwrap_or_default();
            Some(json!({"type": "grpc", "service_name": service}))
        }
        "httpupgrade" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("httpupgrade"));
            if let Some(p) = path {
                t.insert("path".into(), json!(p));
            }
            if let Some(h) = host {
                t.insert("host".into(), json!(h));
            }
            Some(Value::Object(t))
        }
        "h2" | "http" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("http"));
            if let Some(h) = host {
                t.insert("host".into(), json!([h]));
            }
            if let Some(p) = path {
                t.insert("path".into(), json!(p));
            }
            Some(Value::Object(t))
        }
        _ => None, // tcp / raw / kcp / quic-as-transport: no transport object
    }
}

pub fn parse_uri(uri: &str) -> Result<Value> {
    let uri = uri.trim();
    if let Some(rest) = uri.strip_prefix("ss://") {
        parse_ss(rest)
    } else if let Some(rest) = uri.strip_prefix("vmess://") {
        parse_vmess(rest)
    } else if let Some(rest) = uri.strip_prefix("vless://") {
        parse_vless(rest)
    } else if let Some(rest) = uri.strip_prefix("trojan://") {
        parse_trojan(rest)
    } else if let Some(rest) = uri
        .strip_prefix("hysteria2://")
        .or_else(|| uri.strip_prefix("hy2://"))
    {
        parse_hysteria2(rest)
    } else {
        Err(anyhow!("unsupported URI scheme"))
    }
}

/// Split "body?query" honoring that '?' may appear inside a percent-encoded path.
fn split_query(body: &str) -> (&str, HashMap<String, String>) {
    match body.split_once('?') {
        Some((b, q)) => (b, query_map(q)),
        None => (body, HashMap::new()),
    }
}

fn parse_ss(rest: &str) -> Result<Value> {
    let (body, tag) = split_fragment(rest);
    let (body, _query) = split_query(body); // plugin params ignored (unsupported in sing-box ss)
    let (method, password, server, port) = if let Some((userinfo, hostpart)) = body.rsplit_once('@')
    {
        // SIP002: userinfo is base64url or percent-encoded "method:secret"
        let decoded = if userinfo.contains(':') {
            decode_component(userinfo)
        } else {
            b64_decode_string(userinfo).map_err(|_| anyhow!("invalid ss userinfo"))?
        };
        let (m, p) = decoded
            .split_once(':')
            .ok_or_else(|| anyhow!("invalid ss userinfo, expected method:password"))?;
        let (server, port) = host_port(hostpart)?;
        (m.to_string(), p.to_string(), server, port)
    } else {
        // Legacy: base64(method:password@host:port)
        let decoded = b64_decode_string(body).map_err(|_| anyhow!("invalid legacy ss body"))?;
        let (creds, hostpart) = decoded
            .rsplit_once('@')
            .ok_or_else(|| anyhow!("invalid legacy ss body"))?;
        let (m, p) = creds
            .split_once(':')
            .ok_or_else(|| anyhow!("invalid legacy ss credentials"))?;
        let (server, port) = host_port(hostpart)?;
        (m.to_string(), p.to_string(), server, port)
    };
    let tag = if tag.is_empty() {
        fallback_tag(&server, port)
    } else {
        tag
    };
    Ok(json!({
        "type": "shadowsocks", "tag": tag,
        "server": server, "server_port": port,
        "method": method, "password": password,
    }))
}

fn parse_vmess(rest: &str) -> Result<Value> {
    let (body, frag) = split_fragment(rest);
    let decoded = b64_decode_string(body).map_err(|_| anyhow!("invalid vmess base64"))?;
    let v: Value = serde_json::from_str(&decoded).map_err(|_| anyhow!("invalid vmess JSON"))?;
    let server = v["add"].as_str().unwrap_or_default().to_string();
    if server.is_empty() {
        return Err(anyhow!("vmess missing address"));
    }
    let port: u16 = match &v["port"] {
        Value::Number(n) => n.as_u64().unwrap_or(0) as u16,
        Value::String(s) => s.parse().unwrap_or(0),
        _ => 0,
    };
    if port == 0 {
        return Err(anyhow!("vmess missing port"));
    }
    let uuid = v["id"].as_str().unwrap_or_default();
    if uuid.is_empty() {
        return Err(anyhow!("vmess missing uuid"));
    }
    let tag = if !frag.is_empty() {
        frag
    } else if let Some(ps) = v["ps"].as_str().filter(|s| !s.is_empty()) {
        ps.to_string()
    } else {
        fallback_tag(&server, port)
    };
    let mut out = Map::new();
    out.insert("type".into(), json!("vmess"));
    out.insert("tag".into(), json!(tag));
    out.insert("server".into(), json!(server));
    out.insert("server_port".into(), json!(port));
    out.insert("uuid".into(), json!(uuid));
    out.insert(
        "security".into(),
        json!(v["scy"]
            .as_str()
            .filter(|s| !s.is_empty())
            .unwrap_or("auto")),
    );
    let alter_id = match &v["aid"] {
        Value::Number(n) => n.as_u64().unwrap_or(0),
        Value::String(s) => s.parse().unwrap_or(0),
        _ => 0,
    };
    if alter_id > 0 {
        out.insert("alter_id".into(), json!(alter_id));
    }
    let net = v["net"].as_str().unwrap_or("tcp");
    let host = v["host"].as_str().unwrap_or_default();
    let path = v["path"].as_str().unwrap_or_default();
    let transport = match net {
        "ws" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("ws"));
            if !path.is_empty() {
                t.insert("path".into(), json!(path));
            }
            if !host.is_empty() {
                t.insert("headers".into(), json!({"Host": host}));
            }
            Some(Value::Object(t))
        }
        "grpc" => Some(json!({"type": "grpc", "service_name": path})),
        "h2" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("http"));
            if !host.is_empty() {
                t.insert("host".into(), json!([host]));
            }
            if !path.is_empty() {
                t.insert("path".into(), json!(path));
            }
            Some(Value::Object(t))
        }
        "httpupgrade" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("httpupgrade"));
            if !path.is_empty() {
                t.insert("path".into(), json!(path));
            }
            if !host.is_empty() {
                t.insert("host".into(), json!(host));
            }
            Some(Value::Object(t))
        }
        _ => None,
    };
    if let Some(t) = transport {
        out.insert("transport".into(), t);
    }
    if v["tls"].as_str() == Some("tls") {
        let mut tls = Map::new();
        tls.insert("enabled".into(), json!(true));
        let sni = v["sni"].as_str().filter(|s| !s.is_empty()).unwrap_or(host);
        if !sni.is_empty() {
            tls.insert("server_name".into(), json!(sni));
        }
        if let Some(alpn) = v["alpn"].as_str().filter(|s| !s.is_empty()) {
            tls.insert(
                "alpn".into(),
                json!(alpn.split(',').map(str::trim).collect::<Vec<_>>()),
            );
        }
        if let Some(fp) = v["fp"].as_str().filter(|s| !s.is_empty()) {
            tls.insert("utls".into(), json!({"enabled": true, "fingerprint": fp}));
        }
        out.insert("tls".into(), Value::Object(tls));
    }
    Ok(Value::Object(out))
}

/// Parse "user@host:port?query" shared by vless/trojan/hysteria2.
fn split_user_host(body: &str) -> Result<(String, String, u16, HashMap<String, String>)> {
    let (body, q) = split_query(body);
    let (user, hostpart) = body
        .rsplit_once('@')
        .ok_or_else(|| anyhow!("missing user@host"))?;
    let (server, port) = host_port(hostpart)?;
    Ok((decode_component(user), server, port, q))
}

fn parse_vless(rest: &str) -> Result<Value> {
    let (body, tag) = split_fragment(rest);
    let (uuid, server, port, q) = split_user_host(body)?;
    let tag = if tag.is_empty() {
        fallback_tag(&server, port)
    } else {
        tag
    };
    let mut out = Map::new();
    out.insert("type".into(), json!("vless"));
    out.insert("tag".into(), json!(tag));
    out.insert("server".into(), json!(server));
    out.insert("server_port".into(), json!(port));
    out.insert("uuid".into(), json!(uuid));
    if let Some(flow) = q.get("flow").filter(|s| !s.is_empty()) {
        out.insert("flow".into(), json!(flow));
    }
    if let Some(tls) = tls_from_query(&q, &server, false) {
        out.insert("tls".into(), tls);
    }
    if let Some(t) = transport_from_query(&q) {
        out.insert("transport".into(), t);
    }
    Ok(Value::Object(out))
}

fn parse_trojan(rest: &str) -> Result<Value> {
    let (body, tag) = split_fragment(rest);
    let (pw, server, port, q) = split_user_host(body)?;
    let tag = if tag.is_empty() {
        fallback_tag(&server, port)
    } else {
        tag
    };
    let mut out = Map::new();
    out.insert("type".into(), json!("trojan"));
    out.insert("tag".into(), json!(tag));
    out.insert("server".into(), json!(server));
    out.insert("server_port".into(), json!(port));
    out.insert("password".into(), json!(pw));
    // Trojan is TLS by definition.
    let tls = tls_from_query(&q, &server, true).unwrap_or_else(|| json!({"enabled": true}));
    out.insert("tls".into(), tls);
    if let Some(t) = transport_from_query(&q) {
        out.insert("transport".into(), t);
    }
    Ok(Value::Object(out))
}

fn parse_hysteria2(rest: &str) -> Result<Value> {
    let (body, tag) = split_fragment(rest);
    let (auth, server, port, q) = split_user_host(body)?;
    let tag = if tag.is_empty() {
        fallback_tag(&server, port)
    } else {
        tag
    };
    let mut tls = Map::new();
    tls.insert("enabled".into(), json!(true));
    let sni = q
        .get("sni")
        .filter(|s| !s.is_empty())
        .cloned()
        .unwrap_or_else(|| server.clone());
    tls.insert("server_name".into(), json!(sni));
    if q.get("insecure").map(String::as_str) == Some("1") {
        tls.insert("insecure".into(), json!(true));
    }
    tls.insert("alpn".into(), json!(["h3"]));
    let mut out = Map::new();
    out.insert("type".into(), json!("hysteria2"));
    out.insert("tag".into(), json!(tag));
    out.insert("server".into(), json!(server));
    out.insert("server_port".into(), json!(port));
    out.insert("password".into(), json!(auth));
    out.insert("tls".into(), Value::Object(tls));
    if let Some(obfs) = q.get("obfs").filter(|s| !s.is_empty() && *s != "none") {
        out.insert(
            "obfs".into(),
            json!({"type": obfs, "password": q.get("obfs-password").cloned().unwrap_or_default()}),
        );
    }
    Ok(Value::Object(out))
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;

    #[test]
    fn ss_sip002_base64_userinfo() {
        let userinfo =
            base64::engine::general_purpose::URL_SAFE_NO_PAD.encode("aes-256-gcm:s3cr3t");
        let uri = format!("ss://{userinfo}@example.com:8388#JMS%20HK");
        let n = parse_uri(&uri).unwrap();
        assert_eq!(n["type"], "shadowsocks");
        assert_eq!(n["method"], "aes-256-gcm");
        assert_eq!(n["password"], "s3cr3t");
        assert_eq!(n["server"], "example.com");
        assert_eq!(n["server_port"], 8388);
        assert_eq!(n["tag"], "JMS HK");
    }

    #[test]
    fn ss_sip002_plain_userinfo_and_plugin_query() {
        let uri = "ss://aes-128-gcm:pw%40ss@1.2.3.4:8388/?plugin=obfs-local%3Bobfs%3Dhttp#S1";
        let n = parse_uri(uri).unwrap();
        assert_eq!(n["method"], "aes-128-gcm");
        assert_eq!(n["password"], "pw@ss");
        assert_eq!(n["server_port"], 8388);
    }

    #[test]
    fn ss_legacy() {
        let body = STANDARD.encode("chacha20-ietf-poly1305:legacypass@5.6.7.8:1234");
        let uri = format!("ss://{body}#Legacy");
        let n = parse_uri(&uri).unwrap();
        assert_eq!(n["method"], "chacha20-ietf-poly1305");
        assert_eq!(n["password"], "legacypass");
        assert_eq!(n["server"], "5.6.7.8");
        assert_eq!(n["server_port"], 1234);
        assert_eq!(n["tag"], "Legacy");
    }

    #[test]
    fn ss_ipv6() {
        let userinfo = STANDARD.encode("aes-256-gcm:pw");
        let uri = format!("ss://{userinfo}@[2001:db8::1]:8388#v6");
        let n = parse_uri(&uri).unwrap();
        assert_eq!(n["server"], "2001:db8::1");
        assert_eq!(n["server_port"], 8388);
    }

    #[test]
    fn vmess_ws_tls() {
        let cfg = json!({
            "v": "2", "ps": "VM WS", "add": "vm.example.com", "port": "443",
            "id": "b831381d-6324-4d53-ad4f-8cda48b30811", "aid": "0", "scy": "auto",
            "net": "ws", "type": "none", "host": "cdn.example.com", "path": "/ray",
            "tls": "tls", "sni": "cdn.example.com", "alpn": "h2,http/1.1", "fp": "chrome"
        });
        let uri = format!("vmess://{}", STANDARD.encode(cfg.to_string()));
        let n = parse_uri(&uri).unwrap();
        assert_eq!(n["type"], "vmess");
        assert_eq!(n["tag"], "VM WS");
        assert_eq!(n["uuid"], "b831381d-6324-4d53-ad4f-8cda48b30811");
        assert_eq!(n["security"], "auto");
        assert_eq!(n["transport"]["type"], "ws");
        assert_eq!(n["transport"]["path"], "/ray");
        assert_eq!(n["transport"]["headers"]["Host"], "cdn.example.com");
        assert_eq!(n["tls"]["enabled"], true);
        assert_eq!(n["tls"]["server_name"], "cdn.example.com");
        assert_eq!(n["tls"]["alpn"], json!(["h2", "http/1.1"]));
        assert_eq!(n["tls"]["utls"]["fingerprint"], "chrome");
        assert!(n.get("alter_id").is_none());
    }

    #[test]
    fn vmess_numeric_port_alterid_grpc() {
        let cfg = json!({
            "ps": "G", "add": "g.example.com", "port": 2053, "id": "uuid-x",
            "aid": 2, "net": "grpc", "path": "svc", "tls": "tls"
        });
        let uri = format!("vmess://{}", STANDARD.encode(cfg.to_string()));
        let n = parse_uri(&uri).unwrap();
        assert_eq!(n["server_port"], 2053);
        assert_eq!(n["alter_id"], 2);
        assert_eq!(
            n["transport"],
            json!({"type": "grpc", "service_name": "svc"})
        );
    }

    #[test]
    fn vless_reality_vision() {
        let uri = "vless://uuid-r@re.example.com:443?type=tcp&security=reality&sni=www.microsoft.com&fp=chrome&pbk=PUBKEY&sid=ab12&flow=xtls-rprx-vision#Reality";
        let n = parse_uri(uri).unwrap();
        assert_eq!(n["type"], "vless");
        assert_eq!(n["flow"], "xtls-rprx-vision");
        assert_eq!(n["tls"]["reality"]["enabled"], true);
        assert_eq!(n["tls"]["reality"]["public_key"], "PUBKEY");
        assert_eq!(n["tls"]["reality"]["short_id"], "ab12");
        assert_eq!(n["tls"]["utls"]["fingerprint"], "chrome");
        assert_eq!(n["tls"]["server_name"], "www.microsoft.com");
        assert!(n.get("transport").is_none());
    }

    #[test]
    fn vless_ws_no_tls() {
        let uri = "vless://uuid-w@ws.example.com:80?type=ws&path=%2Fws%3Fed%3D2048&host=front.example.com#WS";
        let n = parse_uri(uri).unwrap();
        assert!(n.get("tls").is_none());
        assert_eq!(n["transport"]["type"], "ws");
        assert_eq!(n["transport"]["path"], "/ws?ed=2048");
        assert_eq!(n["transport"]["headers"]["Host"], "front.example.com");
    }

    #[test]
    fn trojan_basic() {
        let uri = "trojan://p%40ss@tj.example.com:443?sni=tj.example.com&allowInsecure=1#TJ";
        let n = parse_uri(uri).unwrap();
        assert_eq!(n["type"], "trojan");
        assert_eq!(n["password"], "p@ss");
        assert_eq!(n["tls"]["enabled"], true);
        assert_eq!(n["tls"]["server_name"], "tj.example.com");
        assert_eq!(n["tls"]["insecure"], true);
    }

    #[test]
    fn trojan_defaults_tls_without_sni() {
        let n = parse_uri("trojan://pw@tj.example.com:443").unwrap();
        assert_eq!(n["tls"]["enabled"], true);
        assert_eq!(n["tls"]["server_name"], "tj.example.com");
        assert_eq!(n["tag"], "tj.example.com:443");
    }

    #[test]
    fn hysteria2_obfs() {
        let uri = "hysteria2://authpw@hy.example.com:8443?sni=hy.example.com&insecure=1&obfs=salamander&obfs-password=obfspw#HY2";
        let n = parse_uri(uri).unwrap();
        assert_eq!(n["type"], "hysteria2");
        assert_eq!(n["password"], "authpw");
        assert_eq!(n["tls"]["alpn"], json!(["h3"]));
        assert_eq!(n["tls"]["insecure"], true);
        assert_eq!(
            n["obfs"],
            json!({"type": "salamander", "password": "obfspw"})
        );
    }

    #[test]
    fn hy2_alias() {
        let n = parse_uri("hy2://pw@h.example.com:443#A").unwrap();
        assert_eq!(n["type"], "hysteria2");
        assert!(n.get("obfs").is_none());
    }

    #[test]
    fn unsupported_scheme_errors() {
        assert!(parse_uri("tuic://x@y:443").is_err());
        assert!(parse_uri("ss://garbage").is_err());
        assert!(parse_uri("trojan://no-at-sign").is_err());
    }
}
