//! Subscription content parsers: Base64 URI lists, plain URI lists, Clash/Mihomo YAML.
//! Every parser produces sing-box 1.12+ outbound JSON objects (with `tag`).

pub mod clash;
pub mod uri;

use anyhow::{anyhow, Result};
use base64::Engine;
use serde_json::Value;

/// Decode base64 in any of the common alphabets/paddings used by subscription providers.
pub fn b64_decode(input: &str) -> Result<Vec<u8>> {
    let cleaned: String = input.chars().filter(|c| !c.is_whitespace()).collect();
    let engines = [
        &base64::engine::general_purpose::STANDARD,
        &base64::engine::general_purpose::URL_SAFE,
        &base64::engine::general_purpose::STANDARD_NO_PAD,
        &base64::engine::general_purpose::URL_SAFE_NO_PAD,
    ];
    for e in engines {
        if let Ok(bytes) = e.decode(&cleaned) {
            return Ok(bytes);
        }
    }
    Err(anyhow!("invalid base64"))
}

pub fn b64_decode_string(input: &str) -> Result<String> {
    Ok(String::from_utf8(b64_decode(input)?)?)
}

/// Detect the subscription format and parse it into sing-box outbounds.
/// Invalid individual entries are skipped; an error is returned only when nothing parses.
pub fn parse_content(content: &str) -> Result<Vec<Value>> {
    let trimmed = content.trim();
    if trimmed.is_empty() {
        return Err(anyhow!("empty subscription content"));
    }
    if trimmed.contains("://") {
        return parse_uri_list(trimmed);
    }
    // Whole-body base64 (Just My Socks and most airport panels).
    if let Ok(decoded) = b64_decode_string(trimmed) {
        if decoded.contains("://") {
            return parse_uri_list(&decoded);
        }
    }
    // Clash / Mihomo YAML.
    if let Ok(nodes) = clash::parse(trimmed) {
        if !nodes.is_empty() {
            return Ok(nodes);
        }
    }
    Err(anyhow!(
        "unrecognized subscription format (expected URI list, base64 URI list or Clash YAML)"
    ))
}

pub fn parse_uri_list(content: &str) -> Result<Vec<Value>> {
    let mut nodes = Vec::new();
    for line in content.lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with('#') || line.starts_with("//") {
            continue;
        }
        match uri::parse_uri(line) {
            Ok(node) => nodes.push(node),
            Err(e) => tracing::debug!("skipping unparseable line: {e}"),
        }
    }
    if nodes.is_empty() {
        return Err(anyhow!("no supported proxy URIs found"));
    }
    Ok(nodes)
}

/// Apply include/exclude regex filters to node tags. Empty regex = no filter.
pub fn filter_nodes(nodes: Vec<Value>, include: &str, exclude: &str) -> Result<Vec<Value>> {
    let inc = if include.is_empty() {
        None
    } else {
        Some(regex::Regex::new(include).map_err(|e| anyhow!("invalid include regex: {e}"))?)
    };
    let exc = if exclude.is_empty() {
        None
    } else {
        Some(regex::Regex::new(exclude).map_err(|e| anyhow!("invalid exclude regex: {e}"))?)
    };
    Ok(nodes
        .into_iter()
        .filter(|n| {
            let tag = n.get("tag").and_then(Value::as_str).unwrap_or("");
            inc.as_ref().map(|r| r.is_match(tag)).unwrap_or(true)
                && !exc.as_ref().map(|r| r.is_match(tag)).unwrap_or(false)
        })
        .collect())
}

/// Deterministic tag deduplication: first occurrence keeps its tag, later
/// collisions get " · <subscription name>" appended, then a numeric suffix.
pub fn dedup_tags(named: Vec<(String, Value)>) -> Vec<Value> {
    let mut seen = std::collections::HashSet::new();
    let mut out = Vec::with_capacity(named.len());
    for (sub_name, mut node) in named {
        let base = node
            .get("tag")
            .and_then(Value::as_str)
            .unwrap_or("node")
            .to_string();
        let mut tag = base.clone();
        if seen.contains(&tag) {
            tag = format!("{base} · {sub_name}");
            let mut i = 2;
            while seen.contains(&tag) {
                tag = format!("{base} · {sub_name} {i}");
                i += 1;
            }
        }
        seen.insert(tag.clone());
        node["tag"] = Value::String(tag);
        out.push(node);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::engine::general_purpose::STANDARD;
    use serde_json::json;

    #[test]
    fn detects_plain_uri_list() {
        let content = "trojan://pw=word@example.com:443?sni=example.com#T1\nss://YWVzLTI1Ni1nY206cGFzcw@1.2.3.4:8388#S1";
        let nodes = parse_content(content).unwrap();
        assert_eq!(nodes.len(), 2);
        assert_eq!(nodes[0]["type"], "trojan");
        assert_eq!(nodes[1]["type"], "shadowsocks");
    }

    #[test]
    fn detects_base64_body() {
        let list =
            "vless://uuid-1@example.com:443?type=ws&path=%2Fws#V1\ntrojan://pw@example.com:443#T1";
        let encoded = STANDARD.encode(list);
        let nodes = parse_content(&encoded).unwrap();
        assert_eq!(nodes.len(), 2);
        assert_eq!(nodes[0]["tag"], "V1");
    }

    #[test]
    fn detects_base64_urlsafe_nopad() {
        let list = "trojan://pw@example.com:443?sni=a.b#T1";
        let encoded = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(list);
        assert_eq!(parse_content(&encoded).unwrap().len(), 1);
    }

    #[test]
    fn detects_clash_yaml() {
        let yaml = r#"
proxies:
  - name: "T1"
    type: trojan
    server: example.com
    port: 443
    password: secret
    sni: example.com
"#;
        let nodes = parse_content(yaml).unwrap();
        assert_eq!(nodes.len(), 1);
        assert_eq!(nodes[0]["type"], "trojan");
    }

    #[test]
    fn skips_garbage_lines() {
        let content =
            "STATUS=traffic left\nEXPIRE=2027-01-01\ntrojan://pw@example.com:443#T1\nnot a uri";
        let nodes = parse_content(content).unwrap();
        assert_eq!(nodes.len(), 1);
    }

    #[test]
    fn rejects_unrecognized() {
        assert!(parse_content("hello world").is_err());
        assert!(parse_content("").is_err());
    }

    #[test]
    fn filters_include_exclude() {
        let nodes = vec![
            json!({"tag": "HK 01"}),
            json!({"tag": "US 01"}),
            json!({"tag": "HK 02 倍率x5"}),
        ];
        let out = filter_nodes(nodes.clone(), "^HK", "倍率").unwrap();
        assert_eq!(out.len(), 1);
        assert_eq!(out[0]["tag"], "HK 01");
        let out = filter_nodes(nodes, "", "US").unwrap();
        assert_eq!(out.len(), 2);
    }

    #[test]
    fn dedup_is_deterministic() {
        let nodes = vec![
            ("A".into(), json!({"tag": "HK"})),
            ("B".into(), json!({"tag": "HK"})),
            ("B".into(), json!({"tag": "HK"})),
            ("C".into(), json!({"tag": "HK · B"})),
        ];
        let out = dedup_tags(nodes);
        let tags: Vec<_> = out.iter().map(|n| n["tag"].as_str().unwrap()).collect();
        assert_eq!(tags, ["HK", "HK · B", "HK · B 2", "HK · B · C"]);
    }
}
