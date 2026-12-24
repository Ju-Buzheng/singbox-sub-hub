use sqlx::sqlite::{SqliteConnectOptions, SqlitePoolOptions};
use sqlx::{Row, SqlitePool};
use std::str::FromStr;

use crate::models::{Settings, Subscription, TokenInfo};

pub async fn connect(path: &str) -> anyhow::Result<SqlitePool> {
    if let Some(parent) = std::path::Path::new(path).parent() {
        if !parent.as_os_str().is_empty() {
            tokio::fs::create_dir_all(parent).await?;
        }
    }
    let opts = SqliteConnectOptions::from_str(path)?
        .create_if_missing(true)
        .foreign_keys(true)
        .journal_mode(sqlx::sqlite::SqliteJournalMode::Wal)
        .busy_timeout(std::time::Duration::from_secs(5));
    let pool = SqlitePoolOptions::new()
        .max_connections(5)
        .connect_with(opts)
        .await?;
    sqlx::migrate!("./migrations").run(&pool).await?;
    Ok(pool)
}

pub fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

pub async fn load_settings(pool: &SqlitePool) -> anyhow::Result<Settings> {
    let row = sqlx::query("SELECT value FROM settings WHERE key = 'app'")
        .fetch_optional(pool)
        .await?;
    match row {
        Some(r) => Ok(serde_json::from_str(&r.try_get::<String, _>("value")?)?),
        None => Ok(Settings::default()),
    }
}

pub async fn save_settings(pool: &SqlitePool, settings: &Settings) -> anyhow::Result<()> {
    let value = serde_json::to_string(settings)?;
    sqlx::query(
        "INSERT INTO settings (key, value) VALUES ('app', ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    )
    .bind(value)
    .execute(pool)
    .await?;
    Ok(())
}

fn row_to_subscription(r: &sqlx::sqlite::SqliteRow) -> Result<Subscription, sqlx::Error> {
    Ok(Subscription {
        id: r.try_get("id")?,
        name: r.try_get("name")?,
        url: r.try_get("url")?,
        enabled: r.try_get::<i64, _>("enabled")? != 0,
        user_agent: r.try_get("user_agent")?,
        headers: serde_json::from_str(&r.try_get::<String, _>("headers")?).unwrap_or_default(),
        include_regex: r.try_get("include_regex")?,
        exclude_regex: r.try_get("exclude_regex")?,
        refresh_interval: r.try_get("refresh_interval")?,
        last_refresh_at: r.try_get("last_refresh_at")?,
        last_status: r.try_get("last_status")?,
        last_error: r.try_get("last_error")?,
        node_count: r.try_get("node_count")?,
    })
}

pub async fn list_subscriptions(pool: &SqlitePool) -> anyhow::Result<Vec<Subscription>> {
    let rows = sqlx::query("SELECT * FROM subscriptions ORDER BY id")
        .fetch_all(pool)
        .await?;
    rows.iter()
        .map(row_to_subscription)
        .collect::<Result<Vec<_>, _>>()
        .map_err(Into::into)
}

pub async fn get_subscription(pool: &SqlitePool, id: i64) -> anyhow::Result<Option<Subscription>> {
    let row = sqlx::query("SELECT * FROM subscriptions WHERE id = ?")
        .bind(id)
        .fetch_optional(pool)
        .await?;
    row.as_ref()
        .map(row_to_subscription)
        .transpose()
        .map_err(Into::into)
}

/// Cached nodes of all enabled subscriptions, in deterministic order
/// (subscription id, then insertion order). Each item: (subscription name, outbound JSON).
pub async fn enabled_nodes(pool: &SqlitePool) -> anyhow::Result<Vec<(String, serde_json::Value)>> {
    let rows = sqlx::query(
        "SELECT s.name AS sub_name, n.outbound AS outbound
         FROM nodes n JOIN subscriptions s ON s.id = n.subscription_id
         WHERE s.enabled = 1
         ORDER BY s.id, n.id",
    )
    .fetch_all(pool)
    .await?;
    let mut out = Vec::with_capacity(rows.len());
    for r in &rows {
        let outbound: serde_json::Value =
            serde_json::from_str(&r.try_get::<String, _>("outbound")?)?;
        out.push((r.try_get::<String, _>("sub_name")?, outbound));
    }
    Ok(out)
}

pub async fn list_tokens(pool: &SqlitePool) -> anyhow::Result<Vec<TokenInfo>> {
    let rows = sqlx::query("SELECT id, name, token, created_at FROM tokens ORDER BY id")
        .fetch_all(pool)
        .await?;
    rows.iter()
        .map(|r| {
            Ok(TokenInfo {
                id: r.try_get("id")?,
                name: r.try_get("name")?,
                token: r.try_get("token")?,
                created_at: r.try_get("created_at")?,
            })
        })
        .collect::<Result<Vec<_>, sqlx::Error>>()
        .map_err(Into::into)
}

pub async fn find_token(pool: &SqlitePool, token: &str) -> anyhow::Result<Option<TokenInfo>> {
    if token.is_empty() {
        return Ok(None);
    }
    let row = sqlx::query("SELECT id, name, token, created_at FROM tokens WHERE token = ?")
        .bind(token)
        .fetch_optional(pool)
        .await?;
    match row {
        Some(r) => Ok(Some(TokenInfo {
            id: r.try_get("id")?,
            name: r.try_get("name")?,
            token: r.try_get("token")?,
            created_at: r.try_get("created_at")?,
        })),
        None => Ok(None),
    }
}
