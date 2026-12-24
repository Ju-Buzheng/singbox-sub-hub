//! Clash / Mihomo YAML `proxies:` parser (ss, vmess, vless, trojan, hysteria2).

use anyhow::{anyhow, Result};
use serde_json::{json, Map, Value};
use serde_yaml::Value as Y;

fn s<'a>(v: &'a Y, key: &str) -> Option<&'a str> {
    v.get(key).and_then(Y::as_str).filter(|s| !s.is_empty())
}

fn b(v: &Y, key: &str) -> bool {
    v.get(key).and_then(Y::as_bool).unwrap_or(false)
}

fn port(v: &Y) -> Option<u16> {
    match v.get("port") {
        Some(Y::Number(n)) => n.as_u64().map(|p| p as u16),
        Some(Y::String(s)) => s.parse().ok(),
        _ => None,
    }
}

fn ws_opts(v: &Y) -> Option<Value> {
    let opts = v.get("ws-opts")?;
    let mut t = Map::new();
    t.insert("type".into(), json!("ws"));
    if let Some(p) = s(opts, "path") {
        t.insert("path".into(), json!(p));
    }
    if let Some(host) = opts.get("headers").and_then(|h| s(h, "Host")) {
        t.insert("headers".into(), json!({"Host": host}));
    }
    Some(Value::Object(t))
}

fn transport(v: &Y) -> Option<Value> {
    match s(v, "network").unwrap_or("tcp") {
        "ws" => ws_opts(v).or_else(|| Some(json!({"type": "ws"}))),
        "grpc" => {
            let service = v
                .get("grpc-opts")
                .and_then(|g| s(g, "grpc-service-name"))
                .unwrap_or_default();
            Some(json!({"type": "grpc", "service_name": service}))
        }
        "httpupgrade" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("httpupgrade"));
            if let Some(opts) = v.get("ws-opts") {
                if let Some(p) = s(opts, "path") {
                    t.insert("path".into(), json!(p));
                }
                if let Some(host) = opts.get("headers").and_then(|h| s(h, "Host")) {
                    t.insert("host".into(), json!(host));
                }
            }
            Some(Value::Object(t))
        }
        "h2" => {
            let mut t = Map::new();
            t.insert("type".into(), json!("http"));
            if let Some(opts) = v.get("h2-opts") {
                if let Some(p) = s(opts, "path") {
                    t.insert("path".into(), json!(p));
                }
                if let Some(hosts) = opts.get("host").and_then(Y::as_sequence) {
                    let hosts: Vec<_> = hosts.iter().filter_map(Y::as_str).collect();
                    if !hosts.is_empty() {
                        t.insert("host".into(), json!(hosts));
                    }
                }
            }
            Some(Value::Object(t))
        }
        _ => None,
    }
}

fn tls(v: &Y, server: &str, force: bool) -> Option<Value> {
    let enabled = force || b(v, "tls");
    let reality = v.get("reality-opts").is_some();
    if !enabled && !reality {
        return None;
    }
    let mut t = Map::new();
    t.insert("enabled".into(), json!(true));
    let sni = s(v, "servername").or_else(|| s(v, "sni")).unwrap_or(server);
    t.insert("server_name".into(), json!(sni));
    if b(v, "skip-cert-verify") {
        t.insert("insecure".into(), json!(true));
    }
    if let Some(alpn) = v.get("alpn").and_then(Y::as_sequence) {
        let alpn: Vec<_> = alpn.iter().filter_map(Y::as_str).collect();
        if !alpn.is_empty() {
            t.insert("alpn".into(), json!(alpn));
        }
    }
    let fp = s(v, "client-fingerprint");
    if let Some(ro) = v.get("reality-opts") {
        let mut reality = Map::new();
        reality.insert("enabled".into(), json!(true));
        if let Some(pbk) = s(ro, "public-key") {
            reality.insert("public_key".into(), json!(pbk));
        }
        if let Some(sid) = s(ro, "short-id") {
            reality.insert("short_id".into(), json!(sid));
        }
        t.insert("reality".into(), Value::Object(reality));
        t.insert(
            "utls".into(),
            json!({"enabled": true, "fingerprint": fp.unwrap_or("chrome")}),
        );
    } else if let Some(fp) = fp {
        t.insert("utls".into(), json!({"enabled": true, "fingerprint": fp}));
    }
    Some(Value::Object(t))
}

pub fn parse(yaml: &str) -> Result<Vec<Value>> {
    let doc: Y = serde_yaml::from_str(yaml).map_err(|e| anyhow!("invalid YAML: {e}"))?;
    let proxies = doc
        .get("proxies")
        .and_then(Y::as_sequence)
        .ok_or_else(|| anyhow!("YAML has no proxies list"))?;
    let mut out = Vec::new();
    for p in proxies {
        match parse_proxy(p) {
            Ok(node) => out.push(node),
            Err(e) => tracing::debug!("skipping clash proxy: {e}"),
        }
    }
    Ok(out)
}

fn parse_proxy(p: &Y) -> Result<Value> {
    let kind = s(p, "type").ok_or_else(|| anyhow!("proxy missing type"))?;
    let server = s(p, "server").ok_or_else(|| anyhow!("proxy missing server"))?;
    let port = port(p).ok_or_else(|| anyhow!("proxy missing port"))?;
    let name = s(p, "name").unwrap_or_default();
    let tag = if name.is_empty() {
        format!("{server}:{port}")
    } else {
        name.to_string()
    };
    let mut o = Map::new();
    o.insert("tag".into(), json!(tag));
    o.insert("server".into(), json!(server));
    o.insert("server_port".into(), json!(port));
    match kind {
        "ss" => {
            o.insert("type".into(), json!("shadowsocks"));
            o.insert(
                "method".into(),
                json!(s(p, "cipher").ok_or_else(|| anyhow!("ss missing cipher"))?),
            );
            o.insert(
                "password".into(),
                json!(s(p, "password").unwrap_or_default()),
            );
        }
        "vmess" => {
            o.insert("type".into(), json!("vmess"));
            o.insert(
                "uuid".into(),
                json!(s(p, "uuid").ok_or_else(|| anyhow!("vmess missing uuid"))?),
            );
            o.insert("security".into(), json!(s(p, "cipher").unwrap_or("auto")));
            let alter_id = p.get("alterId").and_then(Y::as_u64).unwrap_or(0);
            if alter_id > 0 {
                o.insert("alter_id".into(), json!(alter_id));
            }
            if let Some(t) = transport(p) {
                o.insert("transport".into(), t);
            }
            if let Some(t) = tls(p, server, false) {
                o.insert("tls".into(), t);
            }
        }
        "vless" => {
            o.insert("type".into(), json!("vless"));
            o.insert(
                "uuid".into(),
                json!(s(p, "uuid").ok_or_else(|| anyhow!("vless missing uuid"))?),
            );
            if let Some(flow) = s(p, "flow") {
                o.insert("flow".into(), json!(flow));
            }
            if let Some(t) = transport(p) {
                o.insert("transport".into(), t);
            }
            if let Some(t) = tls(p, server, false) {
                o.insert("tls".into(), t);
            }
        }
        "trojan" => {
            o.insert("type".into(), json!("trojan"));
            o.insert(
                "password".into(),
                json!(s(p, "password").unwrap_or_default()),
            );
            if let Some(t) = transport(p) {
                o.insert("transport".into(), t);
            }
            o.insert(
                "tls".into(),
                tls(p, server, true).unwrap_or_else(|| json!({"enabled": true})),
            );
        }
        "hysteria2" | "hy2" => {
            o.insert("type".into(), json!("hysteria2"));
            o.insert(
                "password".into(),
                json!(s(p, "password").unwrap_or_default()),
            );
            let mut t = tls(p, server, true)
                .unwrap_or_else(|| json!({"enabled": true, "server_name": server}));
            t["alpn"] = json!(["h3"]);
            o.insert("tls".into(), t);
            if let Some(obfs) = s(p, "obfs") {
                o.insert(
                    "obfs".into(),
                    json!({"type": obfs, "password": s(p, "obfs-password").unwrap_or_default()}),
                );
            }
        }
        other => return Err(anyhow!("unsupported clash proxy type: {other}")),
    }
    Ok(Value::Object(o))
}

#[cfg(test)]
mod tests {
    use super::*;

    const YAML: &str = r#"
mixed-port: 7890
proxies:
  - name: "SS Node"
    type: ss
    server: ss.example.com
    port: 8388
    cipher: aes-256-gcm
    password: sspw
  - name: "VM Node"
    type: vmess
    server: vm.example.com
    port: 443
    uuid: uuid-vm
    alterId: 0
    cipher: auto
    tls: true
    servername: vm.example.com
    skip-cert-verify: true
    network: ws
    ws-opts:
      path: /vmws
      headers:
        Host: front.example.com
  - name: "VL Reality"
    type: vless
    server: vl.example.com
    port: 443
    uuid: uuid-vl
    flow: xtls-rprx-vision
    tls: true
    servername: www.apple.com
    client-fingerprint: chrome
    reality-opts:
      public-key: PBK
      short-id: "0123"
  - name: "TJ"
    type: trojan
    server: tj.example.com
    port: 443
    password: tjpw
    sni: tj.example.com
    network: grpc
    grpc-opts:
      grpc-service-name: tjsvc
  - name: "HY2"
    type: hysteria2
    server: hy.example.com
    port: 8443
    password: hypw
    obfs: salamander
    obfs-password: obfspw
    skip-cert-verify: true
  - name: "unsupported"
    type: snell
    server: x
    port: 1
rules:
  - MATCH,DIRECT
"#;

    #[test]
    fn parses_all_supported_types() {
        let nodes = parse(YAML).unwrap();
        assert_eq!(nodes.len(), 5);

        assert_eq!(nodes[0]["type"], "shadowsocks");
        assert_eq!(nodes[0]["method"], "aes-256-gcm");
        assert_eq!(nodes[0]["password"], "sspw");

        assert_eq!(nodes[1]["type"], "vmess");
        assert_eq!(nodes[1]["transport"]["type"], "ws");
        assert_eq!(nodes[1]["transport"]["path"], "/vmws");
        assert_eq!(
            nodes[1]["transport"]["headers"]["Host"],
            "front.example.com"
        );
        assert_eq!(nodes[1]["tls"]["insecure"], true);
        assert!(nodes[1].get("alter_id").is_none());

        assert_eq!(nodes[2]["flow"], "xtls-rprx-vision");
        assert_eq!(nodes[2]["tls"]["reality"]["public_key"], "PBK");
        assert_eq!(nodes[2]["tls"]["reality"]["short_id"], "0123");
        assert_eq!(nodes[2]["tls"]["utls"]["fingerprint"], "chrome");

        assert_eq!(nodes[3]["type"], "trojan");
        assert_eq!(nodes[3]["tls"]["server_name"], "tj.example.com");
        assert_eq!(
            nodes[3]["transport"],
            json!({"type": "grpc", "service_name": "tjsvc"})
        );

        assert_eq!(nodes[4]["type"], "hysteria2");
        assert_eq!(
            nodes[4]["obfs"],
            json!({"type": "salamander", "password": "obfspw"})
        );
        assert_eq!(nodes[4]["tls"]["alpn"], json!(["h3"]));
        assert_eq!(nodes[4]["tls"]["insecure"], true);
    }

    #[test]
    fn no_proxies_key_errors() {
        assert!(parse("rules:\n  - MATCH,DIRECT\n").is_err());
    }

    #[test]
    fn empty_proxies_ok() {
        assert_eq!(parse("proxies: []").unwrap().len(), 0);
    }
}
