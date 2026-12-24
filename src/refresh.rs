//! Upstream fetching, parsing, caching and background refresh.

use anyhow::{anyhow, Context};
use sqlx::SqlitePool;

use crate::config::AppConfig;
use crate::db;
use crate::models::{Settings, Subscription};
use crate::parse;
use crate::state::SharedState;

/// Fetch one subscription upstream and replace its cached nodes.
/// On failure the previous cache is kept and the error recorded.
pub async fn refresh_one(
    pool: &SqlitePool,
    http: &reqwest::Client,
    config: &AppConfig,
    sub: &Subscription,
) -> anyhow::Result<usize> {
    let result = fetch_and_parse(http, config, sub).await;
    let now = db::now();
    match result {
        Ok(nodes) => {
            let mut tx = pool.begin().await?;
            sqlx::query("DELETE FROM nodes WHERE subscription_id = ?")
                .bind(sub.id)
                .execute(&mut *tx)
                .await?;
            for node in &nodes {
                let tag = node["tag"].as_str().unwrap_or_default();
                sqlx::query("INSERT INTO nodes (subscription_id, tag, outbound) VALUES (?, ?, ?)")
                    .bind(sub.id)
                    .bind(tag)
                    .bind(node.to_string())
                    .execute(&mut *tx)
                    .await?;
            }
            sqlx::query(
                "UPDATE subscriptions SET last_refresh_at = ?, last_status = 'ok', last_error = '', node_count = ? WHERE id = ?",
            )
            .bind(now)
            .bind(nodes.len() as i64)
            .bind(sub.id)
            .execute(&mut *tx)
            .await?;
            tx.commit().await?;
            Ok(nodes.len())
        }
        Err(e) => {
            let msg = format!("{e:#}");
            sqlx::query(
                "UPDATE subscriptions SET last_refresh_at = ?, last_status = 'error', last_error = ? WHERE id = ?",
            )
            .bind(now)
            .bind(&msg)
            .bind(sub.id)
            .execute(pool)
            .await?;
            Err(e)
        }
    }
}

async fn fetch_and_parse(
    http: &reqwest::Client,
    config: &AppConfig,
    sub: &Subscription,
) -> anyhow::Result<Vec<serde_json::Value>> {
    let mut req = http.get(&sub.url);
    let ua = if sub.user_agent.trim().is_empty() {
        &config.default_user_agent
    } else {
        &sub.user_agent
    };
    req = req.header(reqwest::header::USER_AGENT, ua.as_str());
    if let Some(headers) = sub.headers.as_object() {
        for (k, v) in headers {
            if let Some(v) = v.as_str() {
                req = req.header(k.as_str(), v);
            }
        }
    }
    let resp = req.send().await.context("upstream request failed")?;
    if !resp.status().is_success() {
        return Err(anyhow!("upstream returned HTTP {}", resp.status()));
    }
    let body = resp.text().await.context("reading upstream body failed")?;
    let nodes = parse::parse_content(&body)?;
    let nodes = parse::filter_nodes(nodes, &sub.include_regex, &sub.exclude_regex)?;
    // Per-subscription dedup (same provider listing a node twice).
    let nodes = parse::dedup_tags(nodes.into_iter().map(|n| (sub.name.clone(), n)).collect());
    Ok(nodes)
}

/// Refresh every enabled subscription whose refresh interval has elapsed.
pub async fn refresh_due(state: &SharedState) {
    let subs = match db::list_subscriptions(&state.pool).await {
        Ok(s) => s,
        Err(e) => {
            tracing::warn!("listing subscriptions failed: {e:#}");
            return;
        }
    };
    let now = db::now();
    for sub in subs {
        if !sub.enabled {
            continue;
        }
        let due = match sub.last_refresh_at {
            None => true,
            Some(t) => now - t >= sub.refresh_interval,
        };
        if !due {
            continue;
        }
        match refresh_one(&state.pool, &state.http, &state.config, &sub).await {
            Ok(n) => tracing::info!("refreshed subscription {:?}: {n} nodes", sub.name),
            Err(e) => tracing::warn!("refresh of {:?} failed: {e:#}", sub.name),
        }
    }
}

/// Collect cached nodes of enabled subscriptions, apply global filters and
/// cross-subscription dedup, ready for config generation.
pub async fn collect_nodes(
    pool: &SqlitePool,
    settings: &Settings,
) -> anyhow::Result<Vec<serde_json::Value>> {
    let named = db::enabled_nodes(pool).await?;
    let nodes = parse::dedup_tags(named);
    Ok(parse::filter_nodes(nodes, &settings.include_regex, &settings.exclude_regex)?)
}

pub fn spawn_background(state: SharedState) {
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(std::time::Duration::from_secs(30));
        ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
        loop {
            ticker.tick().await;
            refresh_due(&state).await;
        }
    });
}