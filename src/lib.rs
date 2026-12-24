pub mod api;
pub mod auth;
pub mod config;
pub mod db;
pub mod error;
pub mod models;
pub mod parse;
pub mod refresh;
pub mod ruleset;
pub mod singbox;
pub mod state;
pub mod sub;
pub mod web;

use axum::routing::get;
use axum::Router;
use state::SharedState;

/// Build the full application router (API + subscription endpoints + embedded UI).
pub fn build_router(state: SharedState) -> Router {
    Router::new()
        .route("/healthz", get(|| async { "ok" }))
        .merge(api::router(state.clone()))
        .merge(sub::router())
        .merge(ruleset::router())
        .fallback(web::serve)
        .with_state(state)
}

/// Bootstrap the admin account from environment when none exists yet.
pub async fn bootstrap_admin(state: &SharedState) -> anyhow::Result<()> {
    let exists = sqlx::query("SELECT id FROM admin WHERE id = 1")
        .fetch_optional(&state.pool)
        .await?
        .is_some();
    if exists {
        return Ok(());
    }
    let username = match &state.config.admin_username {
        Some(u) => u.clone(),
        None => return Ok(()), // first-run setup via UI
    };
    let hash = if let Some(hash) = &state.config.admin_password_hash {
        hash.clone()
    } else if let Some(pw) = &state.config.admin_password {
        auth::hash_password(pw)?
    } else {
        anyhow::bail!(
            "ADMIN_USERNAME is set but neither ADMIN_PASSWORD nor ADMIN_PASSWORD_HASH is provided"
        );
    };
    sqlx::query("INSERT INTO admin (id, username, password_hash) VALUES (1, ?, ?)")
        .bind(username)
        .bind(hash)
        .execute(&state.pool)
        .await?;
    tracing::info!("admin account bootstrapped from environment");
    Ok(())
}
