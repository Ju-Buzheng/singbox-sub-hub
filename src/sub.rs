//! Subscription pull endpoints for sing-box clients (SFA remote profiles).
//! Auth: path token, ?token= query, HTTP Basic (password = token), Bearer header.

use axum::extract::{Path, Query, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use base64::Engine;
use serde::Deserialize;
use serde_json::Value;

use crate::db;
use crate::refresh;
use crate::state::SharedState;

pub fn router() -> Router<SharedState> {
    Router::new()
        .route("/sub", get(sub_pull))
        .route("/sub/{token}", get(sub_path))
}

#[derive(Deserialize)]
struct SubQuery {
    token: Option<String>,
}

fn token_from_headers(headers: &HeaderMap) -> Option<String> {
    let auth = headers.get(header::AUTHORIZATION)?.to_str().ok()?;
    if let Some(b64) = auth.strip_prefix("Basic ") {
        let decoded = base64::engine::general_purpose::STANDARD
            .decode(b64.trim())
            .ok()?;
        let decoded = String::from_utf8(decoded).ok()?;
        // Username is ignored; the token is the password (also accept it as username).
        let (user, pass) = decoded.split_once(':')?;
        Some(if pass.is_empty() { user.to_string() } else { pass.to_string() })
    } else {
        auth.strip_prefix("Bearer ").map(|t| t.trim().to_string())
    }
}

async fn sub_path(State(state): State<SharedState>, Path(token): Path<String>) -> Response {
    serve(&state, Some(token)).await
}

async fn sub_pull(
    State(state): State<SharedState>,
    Query(query): Query<SubQuery>,
    headers: HeaderMap,
) -> Response {
    let token = query.token.or_else(|| token_from_headers(&headers));
    serve(&state, token).await
}

async fn serve(state: &SharedState, token: Option<String>) -> Response {
    let token = match token {
        Some(t) if !t.is_empty() => t,
        _ => return unauthorized(),
    };
    match db::find_token(&state.pool, &token).await {
        Ok(Some(_)) => {}
        Ok(None) => return unauthorized(),
        Err(e) => {
            tracing::error!("token lookup failed: {e:#}");
            return (StatusCode::INTERNAL_SERVER_ERROR, "internal error").into_response();
        }
    }
    let config = match build_config(state).await {
        Ok(c) => c,
        Err(e) => {
            tracing::error!("config generation failed: {e:#}");
            return (StatusCode::INTERNAL_SERVER_ERROR, "config generation failed").into_response();
        }
    };
    let body = match serde_json::to_string_pretty(&config) {
        Ok(b) => b,
        Err(_) => return (StatusCode::INTERNAL_SERVER_ERROR, "serialization failed").into_response(),
    };
    (
        StatusCode::OK,
        [
            (header::CONTENT_TYPE, "application/json; charset=utf-8".to_string()),
            (header::CACHE_CONTROL, "no-store".to_string()),
            (header::HeaderName::from_static("profile-title"), "singbox-sub-hub".to_string()),
            (
                header::HeaderName::from_static("subscription-userinfo"),
                "upload=0; download=0; total=0; expire=0".to_string(),
            ),
            (
                header::HeaderName::from_static("profile-update-interval"),
                "6".to_string(),
            ),
        ],
        body,
    )
        .into_response()
}

fn unauthorized() -> Response {
    (
        StatusCode::UNAUTHORIZED,
        [(header::WWW_AUTHENTICATE, "Bearer realm=\"singbox-sub-hub\"")],
        "unauthorized",
    )
        .into_response()
}

async fn build_config(state: &SharedState) -> anyhow::Result<Value> {
    let settings = db::load_settings(&state.pool).await?;
    let nodes = refresh::collect_nodes(&state.pool, &settings).await?;
    Ok(crate::singbox::generate(&nodes, &settings))
}