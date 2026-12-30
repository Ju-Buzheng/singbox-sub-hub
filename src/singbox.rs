//! sing-box 1.12+ configuration generation (SFA / desktop compatible).
//! Uses modern conventions: `endpoints`, `rule_set`, `action: sniff/hijack-dns/reject`,
//! typed DNS servers, `default_domain_resolver`. No deprecated geosite/geoip inline
//! fields, no `block`/`dns-out` outbounds. Remote rule-sets download through
//! `http_client` (sing-box 1.14+); pre-1.14 cores get `download_detour` instead.

use serde_json::{json, Map, Value};

use crate::models::{CustomRule, RoutingMode, RuleAction, RuleKind, Settings};

pub const SELECTOR_TAG: &str = "proxy";
pub const URLTEST_TAG: &str = "auto";
pub const TAILSCALE_TAG: &str = "tailscale-ep";
const TAILSCALE_DNS: &str = "100.100.100.100";

const RULE_SET_BASE: &str = "https://raw.githubusercontent.com/SagerNet/sing-geosite/rule-set";
const RULE_SET_IP_BASE: &str = "https://raw.githubusercontent.com/SagerNet/sing-geoip/rule-set";

/// Generate a complete sing-box 1.12+ config from deduplicated outbound nodes.
/// `base_url` is the public origin the client used to pull this subscription;
/// rule-sets are then served by the hub itself and traffic to it stays direct,
/// so startup and profile refresh never depend on the proxy outbounds.
///
/// Remote rule-sets use the sing-box 1.14+ `http_client` option; see
/// [`generate_with`] for the pre-1.14 `download_detour` fallback.
pub fn generate(nodes: &[Value], settings: &Settings, base_url: Option<&str>) -> Value {
    generate_with(nodes, settings, base_url, false)
}

/// Like [`generate`], but `legacy_rule_set_download` emits the pre-1.14
/// `download_detour` rule-set option instead of `http_client`.
/// `download_detour` is deprecated in sing-box 1.14.0 and removed in 1.16.0,
/// while `http_client` is rejected by 1.12/1.13 cores, so the subscription
/// plane picks the style from the client's advertised core version.
pub fn generate_with(
    nodes: &[Value],
    settings: &Settings,
    base_url: Option<&str>,
    legacy_rule_set_download: bool,
) -> Value {
    let ts = &settings.tailscale;
    let routing = &settings.routing;
    let cn = routing.mode == RoutingMode::CnDirect;
    let base = base_url.map(|b| b.trim_end_matches('/').to_string());
    let hub_host = base
        .as_deref()
        .and_then(|b| b.split_once("://").map(|(_, rest)| rest))
        .map(|rest| strip_port(rest.split('/').next().unwrap_or(rest)));
    let hub_ip = hub_host
        .as_deref()
        .and_then(|h| h.parse::<std::net::IpAddr>().ok());

    let node_tags: Vec<String> = nodes
        .iter()
        .map(|n| n["tag"].as_str().unwrap_or_default().to_string())
        .collect();

    // ---- outbounds ----
    let mut outbounds: Vec<Value> = Vec::new();
    let mut selector_members: Vec<Value> = Vec::new();
    if !node_tags.is_empty() {
        selector_members.push(json!(URLTEST_TAG));
    }
    selector_members.extend(node_tags.iter().map(|t| json!(t)));
    selector_members.push(json!("direct"));
    let default_member = if node_tags.is_empty() {
        "direct"
    } else {
        URLTEST_TAG
    };
    outbounds.push(json!({
        "type": "selector", "tag": SELECTOR_TAG,
        "outbounds": selector_members,
        "default": default_member,
    }));
    if !node_tags.is_empty() {
        outbounds.push(json!({
            "type": "urltest", "tag": URLTEST_TAG,
            "outbounds": node_tags,
            "url": "https://www.gstatic.com/generate_204",
            "interval": "3m",
            "tolerance": 50,
        }));
    }
    outbounds.extend(nodes.iter().cloned());
    outbounds.push(json!({"type": "direct", "tag": "direct"}));

    // ---- endpoints (Tailscale) ----
    let mut endpoints: Vec<Value> = Vec::new();
    if ts.enabled {
        let mut ep = Map::new();
        ep.insert("type".into(), json!("tailscale"));
        ep.insert("tag".into(), json!(TAILSCALE_TAG));
        ep.insert("state_directory".into(), json!("tailscale"));
        if !ts.hostname.is_empty() {
            ep.insert("hostname".into(), json!(ts.hostname));
        }
        ep.insert("accept_routes".into(), json!(ts.accept_routes));
        ep.insert("ephemeral".into(), json!(ts.ephemeral));
        if !ts.exit_node.is_empty() {
            ep.insert("exit_node".into(), json!(ts.exit_node));
            ep.insert(
                "exit_node_allow_lan_access".into(),
                json!(ts.exit_node_allow_lan_access),
            );
        }
        if !ts.control_url.is_empty() {
            ep.insert("control_url".into(), json!(ts.control_url));
        }
        // Security: only embedded when the admin explicitly opts in (UI warns).
        if !ts.auth_key.is_empty() {
            ep.insert("auth_key".into(), json!(ts.auth_key));
        }
        endpoints.push(Value::Object(ep));
    }

    // ---- dns ----
    let mut dns_servers: Vec<Value> = vec![
        json!({"type": "udp", "tag": "dns-local", "server": if cn { "223.5.5.5" } else { "1.1.1.1" }}),
        json!({
            "type": "https", "tag": "dns-proxy", "server": "1.1.1.1",
            "detour": SELECTOR_TAG, "domain_resolver": "dns-local",
        }),
    ];
    let mut dns_rules: Vec<Value> = Vec::new();
    if let (Some(host), None) = (&hub_host, hub_ip) {
        dns_rules.push(json!({"domain_suffix": [host], "server": "dns-local"}));
    }
    if ts.enabled {
        dns_servers.push(json!({"type": "udp", "tag": "dns-tailscale", "server": TAILSCALE_DNS}));
        let suffix = ts.magicdns_suffix.trim_start_matches('.');
        if !suffix.is_empty() {
            dns_rules.push(json!({"domain_suffix": [suffix], "server": "dns-tailscale"}));
        }
    }
    if routing.block_ads {
        dns_rules.push(json!({"rule_set": ["geosite-category-ads-all"], "action": "reject"}));
    }
    for cr in &routing.custom_rules {
        dns_rules.extend(custom_dns_rules(cr, routing.fakeip));
    }
    if cn {
        dns_rules.push(json!({"rule_set": ["geosite-cn"], "server": "dns-local"}));
    }
    if routing.fakeip {
        dns_servers.push(json!({
            "type": "fakeip", "tag": "dns-fake",
            "inet4_range": "198.18.0.0/15", "inet6_range": "fc00::/18",
        }));
        dns_rules.push(json!({"query_type": ["A", "AAAA"], "server": "dns-fake"}));
    }
    let dns = json!({
        "servers": dns_servers,
        "rules": dns_rules,
        "final": "dns-proxy",
        // CN-direct: hand out A records only. With AAAA in answers, apps dial IPv6
        // through the TUN and the direct outbound then fails on interfaces without
        // IPv6 (cellular/WLAN), producing a failed attempt before the IPv4 fallback.
        "strategy": if cn { "ipv4_only" } else { "prefer_ipv4" },
    });

    // ---- route ----
    let mut rules: Vec<Value> = vec![
        json!({"action": "sniff"}),
        json!({"protocol": "dns", "action": "hijack-dns"}),
        json!({"ip_is_private": true, "outbound": "direct"}),
    ];
    if let Some(ip) = hub_ip {
        let prefix = if ip.is_ipv4() { 32 } else { 128 };
        rules.push(json!({"ip_cidr": [format!("{ip}/{prefix}")], "outbound": "direct"}));
    } else if let Some(host) = &hub_host {
        rules.push(json!({"domain_suffix": [host], "outbound": "direct"}));
    }
    if ts.enabled {
        let mut cidrs: Vec<String> = vec!["100.64.0.0/10".into()];
        for c in &ts.subnets {
            let c = c.trim();
            if !c.is_empty() && !cidrs.iter().any(|x| x == c) {
                cidrs.push(c.to_string());
            }
        }
        rules.push(json!({"ip_cidr": cidrs, "outbound": TAILSCALE_TAG}));
        let suffix = ts.magicdns_suffix.trim_start_matches('.');
        if !suffix.is_empty() {
            rules.push(json!({"domain_suffix": [suffix], "outbound": TAILSCALE_TAG}));
        }
    }
    if routing.block_quic {
        rules.push(json!({"network": "udp", "port": [443], "action": "reject"}));
    }
    if routing.block_ads {
        rules.push(json!({"rule_set": ["geosite-category-ads-all"], "action": "reject"}));
    }
    for cr in &routing.custom_rules {
        if let Some(r) = custom_rule(cr) {
            rules.push(r);
        }
    }
    if cn {
        rules.push(json!({"rule_set": ["geosite-cn", "geoip-cn"], "outbound": "direct"}));
    }

    let mut rule_sets: Vec<Value> = Vec::new();
    let mut add_set = |tag: &str, upstream: String| {
        let url = match &base {
            Some(b) => format!("{b}/ruleset/{tag}.srs"),
            None => upstream,
        };
        let mut set = json!({
            "type": "remote", "tag": tag, "format": "binary", "url": url,
        });
        // Direct download so clients can start before any proxy outbound works.
        if legacy_rule_set_download {
            set["download_detour"] = json!("direct");
        } else {
            set["http_client"] = json!({"detour": "direct"});
        }
        rule_sets.push(set);
    };
    if cn {
        add_set("geosite-cn", format!("{RULE_SET_BASE}/geosite-cn.srs"));
        add_set("geoip-cn", format!("{RULE_SET_IP_BASE}/geoip-cn.srs"));
    }
    if routing.block_ads {
        add_set(
            "geosite-category-ads-all",
            format!("{RULE_SET_BASE}/geosite-category-ads-all.srs"),
        );
    }

    let mut route = Map::new();
    route.insert("rules".into(), Value::Array(rules));
    if !rule_sets.is_empty() {
        route.insert("rule_set".into(), Value::Array(rule_sets));
    }
    route.insert("final".into(), json!(SELECTOR_TAG));
    route.insert("auto_detect_interface".into(), json!(true));
    route.insert("default_domain_resolver".into(), json!("dns-local"));

    // ---- assemble ----
    let mut config = Map::new();
    config.insert("log".into(), json!({"level": "info", "timestamp": true}));
    config.insert("dns".into(), dns);
    config.insert(
        "inbounds".into(),
        json!([{
            "type": "tun", "tag": "tun-in",
            "address": ["172.19.0.1/30", "fdfe:dcba:9876::1/126"],
            "mtu": 9000,
            "auto_route": true,
            "strict_route": true,
            "stack": "mixed",
        }]),
    );
    if !endpoints.is_empty() {
        config.insert("endpoints".into(), Value::Array(endpoints));
    }
    config.insert("outbounds".into(), Value::Array(outbounds));
    config.insert("route".into(), Value::Object(route));
    config.insert(
        "experimental".into(),
        json!({"cache_file": {"enabled": true}}),
    );
    Value::Object(config)
}

/// Host without port: `example.com:8080` -> `example.com`, `[::1]:8080` -> `::1`.
fn strip_port(host: &str) -> String {
    if let Some(rest) = host.strip_prefix('[') {
        return rest.split(']').next().unwrap_or(rest).to_string();
    }
    match host.rsplit_once(':') {
        Some((h, port)) if !h.contains(':') && port.chars().all(|c| c.is_ascii_digit()) => {
            h.to_string()
        }
        _ => host.to_string(),
    }
}

fn custom_rule(cr: &CustomRule) -> Option<Value> {
    let values: Vec<&str> = cr
        .values
        .iter()
        .map(|v| v.trim())
        .filter(|v| !v.is_empty())
        .collect();
    if values.is_empty() {
        return None;
    }
    let mut r = Map::new();
    let key = match cr.kind {
        RuleKind::DomainSuffix => "domain_suffix",
        RuleKind::DomainKeyword => "domain_keyword",
        RuleKind::Domain => "domain",
        RuleKind::IpCidr => "ip_cidr",
    };
    r.insert(key.into(), json!(values));
    match cr.action {
        RuleAction::Proxy => r.insert("outbound".into(), json!(SELECTOR_TAG)),
        RuleAction::Direct => r.insert("outbound".into(), json!("direct")),
        RuleAction::Reject => r.insert("action".into(), json!("reject")),
    };
    Some(Value::Object(r))
}

fn custom_dns_rules(cr: &CustomRule, fakeip: bool) -> Vec<Value> {
    let key = match cr.kind {
        RuleKind::DomainSuffix => "domain_suffix",
        RuleKind::DomainKeyword => "domain_keyword",
        RuleKind::Domain => "domain",
        RuleKind::IpCidr => return Vec::new(),
    };
    let values: Vec<&str> = cr
        .values
        .iter()
        .map(|v| v.trim())
        .filter(|v| !v.is_empty())
        .collect();
    if values.is_empty() {
        return Vec::new();
    }
    match cr.action {
        RuleAction::Direct => vec![json!({key: values, "server": "dns-local"})],
        RuleAction::Reject => vec![json!({key: values, "action": "reject"})],
        RuleAction::Proxy if fakeip => vec![
            json!({key: values, "query_type": ["A", "AAAA"], "server": "dns-fake"}),
            json!({key: values, "server": "dns-proxy"}),
        ],
        RuleAction::Proxy => vec![json!({key: values, "server": "dns-proxy"})],
    }
}

/// Redact credentials of a single outbound node.
pub fn redact_outbound(o: &mut Value) {
    for key in ["password", "uuid"] {
        if o.get(key).is_some() {
            o[key] = json!("REDACTED");
        }
    }
    if let Some(obfs) = o.get_mut("obfs") {
        if obfs.get("password").is_some() {
            obfs["password"] = json!("REDACTED");
        }
    }
}

/// Redact credentials of a single endpoint (Tailscale auth key).
pub fn redact_endpoint(e: &mut Value) {
    if e.get("auth_key").is_some() {
        e["auth_key"] = json!("REDACTED");
    }
}

/// Redact credentials for the authenticated config preview.
pub fn redact(config: &Value) -> Value {
    let mut c = config.clone();
    if let Some(outbounds) = c.get_mut("outbounds").and_then(Value::as_array_mut) {
        for o in outbounds {
            redact_outbound(o);
        }
    }
    if let Some(endpoints) = c.get_mut("endpoints").and_then(Value::as_array_mut) {
        for e in endpoints {
            redact_endpoint(e);
        }
    }
    c
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{RoutingSettings, TailscaleSettings};

    fn nodes() -> Vec<Value> {
        vec![
            json!({"type": "trojan", "tag": "T1", "server": "t.example.com", "server_port": 443, "password": "secret", "tls": {"enabled": true}}),
            json!({"type": "hysteria2", "tag": "H1", "server": "h.example.com", "server_port": 8443, "password": "hpw", "obfs": {"type": "salamander", "password": "opw"}}),
        ]
    }

    #[test]
    fn base_structure_is_1_12() {
        let c = generate(&nodes(), &Settings::default(), None);
        // modern actions, no deprecated constructs
        let rules = c["route"]["rules"].as_array().unwrap();
        assert_eq!(rules[0], json!({"action": "sniff"}));
        assert_eq!(rules[1], json!({"protocol": "dns", "action": "hijack-dns"}));
        assert!(rules
            .iter()
            .any(|r| r["ip_is_private"] == true && r["outbound"] == "direct"));
        assert_eq!(c["route"]["default_domain_resolver"], "dns-local");
        assert_eq!(c["route"]["final"], "proxy");
        let text = c.to_string();
        assert!(!text.contains("\"geosite:"));
        assert!(!text.contains("\"geoip:"));
        assert!(!text.contains("dns-out"));
        assert!(!text.contains("\"block\""));
        // selector + urltest + nodes + direct
        let obs = c["outbounds"].as_array().unwrap();
        assert_eq!(obs[0]["type"], "selector");
        assert_eq!(obs[0]["outbounds"], json!(["auto", "T1", "H1", "direct"]));
        assert_eq!(obs[1]["type"], "urltest");
        assert_eq!(obs[1]["outbounds"], json!(["T1", "H1"]));
        assert_eq!(obs.last().unwrap()["type"], "direct");
        // tun inbound
        assert_eq!(c["inbounds"][0]["type"], "tun");
        assert_eq!(c["inbounds"][0]["auto_route"], true);
        assert_eq!(c["inbounds"][0]["strict_route"], true);
        // typed dns servers
        assert_eq!(c["dns"]["servers"][0]["type"], "udp");
        assert_eq!(c["dns"]["servers"][1]["type"], "https");
        assert_eq!(c["dns"]["servers"][1]["domain_resolver"], "dns-local");
        // cn direct rule sets
        assert!(c["route"]["rule_set"]
            .as_array()
            .unwrap()
            .iter()
            .any(|r| r["tag"] == "geoip-cn"));
        // no AAAA handed to apps: direct dials must not try IPv6 on v4-only links
        assert_eq!(c["dns"]["strategy"], "ipv4_only");
    }

    #[test]
    fn empty_nodes_still_valid() {
        let c = generate(&[], &Settings::default(), None);
        assert_eq!(c["outbounds"][0]["outbounds"], json!(["direct"]));
        assert_eq!(c["outbounds"][0]["default"], "direct");
        assert_eq!(c["outbounds"].as_array().unwrap().len(), 2);
    }

    #[test]
    fn tailscale_endpoint_and_routes() {
        let settings = Settings {
            tailscale: TailscaleSettings {
                enabled: true,
                hostname: "pixel".into(),
                accept_routes: true,
                exit_node: "home-exit".into(),
                exit_node_allow_lan_access: true,
                control_url: "https://hs.example.com".into(),
                subnets: vec!["192.168.50.0/24".into()],
                magicdns_suffix: "ts.net".into(),
                ..Default::default()
            },
            ..Default::default()
        };
        let c = generate(&nodes(), &settings, None);
        let ep = &c["endpoints"][0];
        assert_eq!(ep["type"], "tailscale");
        assert_eq!(ep["tag"], "tailscale-ep");
        assert_eq!(ep["hostname"], "pixel");
        assert_eq!(ep["accept_routes"], true);
        assert_eq!(ep["exit_node"], "home-exit");
        assert_eq!(ep["exit_node_allow_lan_access"], true);
        assert_eq!(ep["control_url"], "https://hs.example.com");
        assert_eq!(ep["state_directory"], "tailscale");
        // no auth key by default
        assert!(ep.get("auth_key").is_none());
        // routes
        let rules = c["route"]["rules"].as_array().unwrap();
        assert!(rules.iter().any(
            |r| r["ip_cidr"] == json!(["100.64.0.0/10", "192.168.50.0/24"])
                && r["outbound"] == "tailscale-ep"
        ));
        assert!(rules
            .iter()
            .any(|r| r["domain_suffix"] == json!(["ts.net"]) && r["outbound"] == "tailscale-ep"));
        // magicdns
        assert!(c["dns"]["servers"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["tag"] == "dns-tailscale" && s["server"] == "100.100.100.100"));
        assert_eq!(
            c["dns"]["rules"][0],
            json!({"domain_suffix": ["ts.net"], "server": "dns-tailscale"})
        );
    }

    #[test]
    fn auth_key_only_when_explicitly_set() {
        let settings = Settings {
            tailscale: TailscaleSettings {
                enabled: true,
                auth_key: "tskey-auth-XXX".into(),
                ..Default::default()
            },
            ..Default::default()
        };
        let c = generate(&nodes(), &settings, None);
        assert_eq!(c["endpoints"][0]["auth_key"], "tskey-auth-XXX");
        let r = redact(&c);
        assert_eq!(r["endpoints"][0]["auth_key"], "REDACTED");
    }

    #[test]
    fn tailscale_disabled_no_endpoint() {
        let c = generate(&nodes(), &Settings::default(), None);
        assert!(c.get("endpoints").is_none());
        assert!(!c.to_string().contains("100.64.0.0/10"));
    }

    #[test]
    fn global_mode_drops_cn_rules() {
        let settings = Settings {
            routing: RoutingSettings {
                mode: RoutingMode::Global,
                ..Default::default()
            },
            ..Default::default()
        };
        let c = generate(&nodes(), &settings, None);
        assert!(c["route"].get("rule_set").is_none());
        assert!(!c.to_string().contains("geosite-cn"));
        assert_eq!(c["dns"]["servers"][0]["server"], "1.1.1.1");
        assert_eq!(c["dns"]["strategy"], "prefer_ipv4");
    }

    #[test]
    fn options_fakeip_quic_ads_custom() {
        let settings = Settings {
            routing: RoutingSettings {
                mode: RoutingMode::CnDirect,
                block_ads: true,
                block_quic: true,
                fakeip: true,
                custom_rules: vec![
                    CustomRule {
                        kind: RuleKind::DomainSuffix,
                        values: vec!["corp.example.com".into()],
                        action: RuleAction::Direct,
                    },
                    CustomRule {
                        kind: RuleKind::IpCidr,
                        values: vec!["10.99.0.0/16".into()],
                        action: RuleAction::Reject,
                    },
                ],
            },
            ..Default::default()
        };
        let c = generate(&nodes(), &settings, None);
        let rules = c["route"]["rules"].as_array().unwrap();
        assert!(rules.iter().any(|r| r["network"] == "udp"
            && r["port"] == json!([443])
            && r["action"] == "reject"));
        assert!(rules.iter().any(
            |r| r["rule_set"] == json!(["geosite-category-ads-all"]) && r["action"] == "reject"
        ));
        assert!(rules.iter().any(
            |r| r["domain_suffix"] == json!(["corp.example.com"]) && r["outbound"] == "direct"
        ));
        assert!(rules
            .iter()
            .any(|r| r["ip_cidr"] == json!(["10.99.0.0/16"]) && r["action"] == "reject"));
        assert!(c["dns"]["servers"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["type"] == "fakeip"));
        let dns_rules = c["dns"]["rules"].as_array().unwrap();
        let corp_pos = dns_rules
            .iter()
            .position(|r| {
                r["domain_suffix"] == json!(["corp.example.com"]) && r["server"] == "dns-local"
            })
            .expect("custom direct domain should sync to dns-local");
        let fake_pos = dns_rules
            .iter()
            .position(|r| r["query_type"] == json!(["A", "AAAA"]) && r["server"] == "dns-fake")
            .expect("fakeip catch-all rule should exist");
        assert!(corp_pos < fake_pos);
        assert!(!dns_rules.iter().any(|r| r.get("ip_cidr").is_some()));
    }

    #[test]
    fn custom_domain_rules_sync_to_dns_and_preserve_precedence() {
        let mut settings = Settings {
            tailscale: TailscaleSettings {
                enabled: true,
                magicdns_suffix: "ts.example.com".into(),
                ..Default::default()
            },
            routing: RoutingSettings {
                mode: RoutingMode::CnDirect,
                block_ads: false,
                block_quic: false,
                fakeip: false,
                custom_rules: vec![
                    CustomRule {
                        kind: RuleKind::DomainSuffix,
                        values: vec![
                            " corp.example.com ".into(),
                            "example.com".into(),
                            " ".into(),
                        ],
                        action: RuleAction::Direct,
                    },
                    CustomRule {
                        kind: RuleKind::Domain,
                        values: vec!["ads.example.org".into()],
                        action: RuleAction::Reject,
                    },
                    CustomRule {
                        kind: RuleKind::DomainKeyword,
                        values: vec!["forceproxy".into()],
                        action: RuleAction::Proxy,
                    },
                    CustomRule {
                        kind: RuleKind::IpCidr,
                        values: vec!["10.88.0.0/16".into()],
                        action: RuleAction::Direct,
                    },
                ],
            },
            ..Default::default()
        };

        let c = generate(&nodes(), &settings, Some("https://hub.example.com"));
        let dns_rules = c["dns"]["rules"].as_array().unwrap();
        assert_eq!(
            dns_rules,
            &vec![
                json!({"domain_suffix": ["hub.example.com"], "server": "dns-local"}),
                json!({"domain_suffix": ["ts.example.com"], "server": "dns-tailscale"}),
                json!({"domain_suffix": ["corp.example.com", "example.com"], "server": "dns-local"}),
                json!({"domain": ["ads.example.org"], "action": "reject"}),
                json!({"domain_keyword": ["forceproxy"], "server": "dns-proxy"}),
                json!({"rule_set": ["geosite-cn"], "server": "dns-local"}),
            ]
        );
        let route_rules = c["route"]["rules"].as_array().unwrap();
        let ts_route_pos = route_rules
            .iter()
            .position(|r| {
                r["domain_suffix"] == json!(["ts.example.com"]) && r["outbound"] == "tailscale-ep"
            })
            .expect("tailscale suffix route should exist");
        let custom_route_pos = route_rules
            .iter()
            .position(|r| {
                r["domain_suffix"] == json!(["corp.example.com", "example.com"])
                    && r["outbound"] == "direct"
            })
            .expect("custom direct suffix route should exist");
        assert!(ts_route_pos < custom_route_pos);

        settings.routing.fakeip = true;
        let c = generate(&nodes(), &settings, Some("https://hub.example.com"));
        let dns_rules = c["dns"]["rules"].as_array().unwrap();
        assert_eq!(
            dns_rules,
            &vec![
                json!({"domain_suffix": ["hub.example.com"], "server": "dns-local"}),
                json!({"domain_suffix": ["ts.example.com"], "server": "dns-tailscale"}),
                json!({"domain_suffix": ["corp.example.com", "example.com"], "server": "dns-local"}),
                json!({"domain": ["ads.example.org"], "action": "reject"}),
                json!({"domain_keyword": ["forceproxy"], "query_type": ["A", "AAAA"], "server": "dns-fake"}),
                json!({"domain_keyword": ["forceproxy"], "server": "dns-proxy"}),
                json!({"rule_set": ["geosite-cn"], "server": "dns-local"}),
                json!({"query_type": ["A", "AAAA"], "server": "dns-fake"}),
            ]
        );
    }

    #[test]
    fn base_url_self_hosts_rulesets_and_bypasses_proxy() {
        let c = generate(
            &nodes(),
            &Settings::default(),
            Some("https://hub.example.com/"),
        );
        let sets = c["route"]["rule_set"].as_array().unwrap();
        assert!(sets.iter().all(|r| r["url"]
            == json!(format!(
                "https://hub.example.com/ruleset/{}.srs",
                r["tag"].as_str().unwrap()
            ))));
        assert!(sets.iter().all(|r| r["http_client"]["detour"] == "direct"));
        let rules = c["route"]["rules"].as_array().unwrap();
        assert!(
            rules
                .iter()
                .any(|r| r["domain_suffix"] == json!(["hub.example.com"])
                    && r["outbound"] == "direct")
        );
        assert_eq!(
            c["dns"]["rules"][0],
            json!({"domain_suffix": ["hub.example.com"], "server": "dns-local"})
        );
        // IP origin with port becomes a /32 direct rule, not a domain rule
        let c = generate(
            &nodes(),
            &Settings::default(),
            Some("http://192.168.20.18:8080"),
        );
        let rules = c["route"]["rules"].as_array().unwrap();
        assert!(rules
            .iter()
            .any(|r| r["ip_cidr"] == json!(["192.168.20.18/32"]) && r["outbound"] == "direct"));
        assert!(!c["dns"]["rules"]
            .as_array()
            .unwrap()
            .iter()
            .any(|r| r.get("domain_suffix").is_some()));
        // no origin: upstream GitHub URLs remain
        let c = generate(&nodes(), &Settings::default(), None);
        assert!(c["route"]["rule_set"][0]["url"]
            .as_str()
            .unwrap()
            .starts_with("https://raw.githubusercontent.com"));
    }

    #[test]
    fn rule_set_download_style_follows_core_version() {
        let modern = generate(&nodes(), &Settings::default(), None);
        let sets = modern["route"]["rule_set"].as_array().unwrap();
        assert!(!sets.is_empty());
        for r in sets {
            assert_eq!(r["http_client"], json!({"detour": "direct"}));
            assert!(r.get("download_detour").is_none());
        }
        let legacy = generate_with(&nodes(), &Settings::default(), None, true);
        let sets = legacy["route"]["rule_set"].as_array().unwrap();
        assert!(!sets.is_empty());
        for r in sets {
            assert_eq!(r["download_detour"], "direct");
            assert!(r.get("http_client").is_none());
        }
    }

    #[test]
    fn redaction_hides_secrets() {
        let c = generate(&nodes(), &Settings::default(), None);
        let r = redact(&c);
        let text = r.to_string();
        assert!(!text.contains("secret"));
        assert!(!text.contains("hpw"));
        assert!(!text.contains("opw"));
        assert!(text.contains("REDACTED"));
        // original untouched
        assert_eq!(c["outbounds"][2]["password"], "secret");
    }
}
