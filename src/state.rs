use std::sync::Arc;
use std::time::Duration;

use sqlx::SqlitePool;

use crate::auth::RateLimiter;
use crate::config::AppConfig;

pub struct AppState {
    pub pool: SqlitePool,
    pub config: AppConfig,
    pub limiter: Arc<RateLimiter>,
    pub http: reqwest::Client,
}

pub type SharedState = Arc<AppState>;

impl AppState {
    pub fn new(pool: SqlitePool, config: AppConfig) -> anyhow::Result<SharedState> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(config.fetch_timeout_secs))
            .user_agent(config.default_user_agent.clone())
            .build()?;
        Ok(Arc::new(Self {
            pool,
            config,
            limiter: Arc::new(RateLimiter::new(5, Duration::from_secs(60))),
            http,
        }))
    }
}
