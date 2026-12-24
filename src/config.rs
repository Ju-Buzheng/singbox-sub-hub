use std::env;

#[derive(Clone, Debug)]
pub struct AppConfig {
    pub bind: String,
    pub database_path: String,
    pub cookie_secure: bool,
    pub session_ttl_hours: i64,
    pub trust_proxy: bool,
    pub admin_username: Option<String>,
    pub admin_password: Option<String>,
    pub admin_password_hash: Option<String>,
    pub default_user_agent: String,
    pub fetch_timeout_secs: u64,
}

fn var(key: &str) -> Option<String> {
    env::var(key).ok().filter(|v| !v.trim().is_empty())
}

fn bool_var(key: &str, default: bool) -> bool {
    match var(key).as_deref() {
        Some("1" | "true" | "yes" | "on") => true,
        Some("0" | "false" | "no" | "off") => false,
        _ => default,
    }
}

impl AppConfig {
    pub fn from_env() -> Self {
        Self {
            bind: var("BIND").unwrap_or_else(|| "0.0.0.0:8080".into()),
            database_path: var("DATABASE_PATH").unwrap_or_else(|| "data/singbox-sub-hub.db".into()),
            cookie_secure: bool_var("COOKIE_SECURE", false),
            session_ttl_hours: var("SESSION_TTL_HOURS")
                .and_then(|v| v.parse().ok())
                .unwrap_or(168),
            trust_proxy: bool_var("TRUST_PROXY", false),
            admin_username: var("ADMIN_USERNAME"),
            admin_password: var("ADMIN_PASSWORD"),
            admin_password_hash: var("ADMIN_PASSWORD_HASH"),
            default_user_agent: var("DEFAULT_USER_AGENT").unwrap_or_else(|| "clash.meta".into()),
            fetch_timeout_secs: var("FETCH_TIMEOUT_SECS")
                .and_then(|v| v.parse().ok())
                .unwrap_or(20),
        }
    }
}
