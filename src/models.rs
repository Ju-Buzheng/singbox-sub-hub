use serde::{Deserialize, Serialize};

/// Persisted application settings (single JSON blob under settings key "app").
#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Settings {
    pub tailscale: TailscaleSettings,
    pub routing: RoutingSettings,
    /// Global node-name filters applied after per-subscription filters.
    pub include_regex: String,
    pub exclude_regex: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            tailscale: TailscaleSettings::default(),
            routing: RoutingSettings::default(),
            include_regex: String::new(),
            exclude_regex: String::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct TailscaleSettings {
    pub enabled: bool,
    pub hostname: String,
    pub accept_routes: bool,
    pub exit_node: String,
    pub exit_node_allow_lan_access: bool,
    /// Optional custom coordination server (Headscale). Empty = Tailscale default.
    pub control_url: String,
    /// SECURITY: embedding an auth key in a remote subscription leaks it to every
    /// holder of the subscription URL. Empty by default; prefer interactive login.
    pub auth_key: String,
    pub ephemeral: bool,
    /// Extra tailnet subnet CIDRs routed to the Tailscale endpoint (beyond 100.64.0.0/10).
    pub subnets: Vec<String>,
    /// MagicDNS search suffix routed to Tailscale DNS (100.100.100.100).
    pub magicdns_suffix: String,
}

impl Default for TailscaleSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            hostname: "singbox".into(),
            accept_routes: false,
            exit_node: String::new(),
            exit_node_allow_lan_access: false,
            control_url: String::new(),
            auth_key: String::new(),
            ephemeral: false,
            subnets: Vec::new(),
            magicdns_suffix: "ts.net".into(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RoutingMode {
    /// CN domains/IPs direct, everything else proxied.
    CnDirect,
    /// Everything proxied except private/LAN and tailnet.
    Global,
}

impl Default for RoutingMode {
    fn default() -> Self {
        Self::CnDirect
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RuleKind {
    DomainSuffix,
    DomainKeyword,
    Domain,
    IpCidr,
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RuleAction {
    Proxy,
    Direct,
    Reject,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CustomRule {
    pub kind: RuleKind,
    pub values: Vec<String>,
    pub action: RuleAction,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct RoutingSettings {
    pub mode: RoutingMode,
    pub block_ads: bool,
    pub block_quic: bool,
    /// Use a fake-ip DNS server for proxied A/AAAA queries (TUN only).
    pub fakeip: bool,
    pub custom_rules: Vec<CustomRule>,
}

impl Default for RoutingSettings {
    fn default() -> Self {
        Self {
            mode: RoutingMode::default(),
            block_ads: false,
            block_quic: false,
            fakeip: false,
            custom_rules: Vec::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct Subscription {
    pub id: i64,
    pub name: String,
    pub url: String,
    pub enabled: bool,
    pub user_agent: String,
    pub headers: serde_json::Value,
    pub include_regex: String,
    pub exclude_regex: String,
    pub refresh_interval: i64,
    pub last_refresh_at: Option<i64>,
    pub last_status: String,
    pub last_error: String,
    pub node_count: i64,
}

#[derive(Clone, Debug, Deserialize)]
pub struct SubscriptionInput {
    pub name: String,
    pub url: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
    #[serde(default)]
    pub user_agent: String,
    #[serde(default)]
    pub headers: serde_json::Value,
    #[serde(default)]
    pub include_regex: String,
    #[serde(default)]
    pub exclude_regex: String,
    #[serde(default = "default_interval")]
    pub refresh_interval: i64,
}

fn default_true() -> bool {
    true
}
fn default_interval() -> i64 {
    3600
}

impl SubscriptionInput {
    pub fn validate(&self) -> Result<(), String> {
        if self.name.trim().is_empty() {
            return Err("name is required".into());
        }
        let url = self.url.trim();
        if !(url.starts_with("http://") || url.starts_with("https://")) {
            return Err("url must be http(s)".into());
        }
        if self.refresh_interval < 60 {
            return Err("refresh_interval must be >= 60 seconds".into());
        }
        if !self.headers.is_null() && !self.headers.is_object() {
            return Err("headers must be a JSON object of header name/value pairs".into());
        }
        for re in [&self.include_regex, &self.exclude_regex] {
            if !re.is_empty() {
                regex::Regex::new(re).map_err(|e| format!("invalid regex {re:?}: {e}"))?;
            }
        }
        Ok(())
    }
}

#[derive(Clone, Debug, Serialize)]
pub struct TokenInfo {
    pub id: i64,
    pub name: String,
    pub token: String,
    pub created_at: i64,
}

