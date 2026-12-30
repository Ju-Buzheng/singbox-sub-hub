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
        Some(if pass.is_empty() {
            user.to_string()
        } else {
            pass.to_string()
        })
    } else {
        auth.strip_prefix("Bearer ").map(|t| t.trim().to_string())
    }
}

async fn sub_path(
    State(state): State<SharedState>,
    Path(token): Path<String>,
    headers: HeaderMap,
) -> Response {
    serve(&state, Some(token), &headers).await
}

async fn sub_pull(
    State(state): State<SharedState>,
    Query(query): Query<SubQuery>,
    headers: HeaderMap,
) -> Response {
    let token = query.token.or_else(|| token_from_headers(&headers));
    serve(&state, token, &headers).await
}

/// Public origin the client reached us at, so generated configs can point
/// rule-sets and direct-bypass rules back at this hub.
pub fn base_url(headers: &HeaderMap, trust_proxy: bool) -> Option<String> {
    let forwarded = |name: &str| -> Option<String> {
        if !trust_proxy {
            return None;
        }
        headers
            .get(name)
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.split(',').next())
            .map(|v| v.trim().to_string())
            .filter(|v| !v.is_empty())
    };
    let host = forwarded("x-forwarded-host")
        .or_else(|| {
            headers
                .get(header::HOST)
                .and_then(|v| v.to_str().ok())
                .map(|v| v.trim().to_string())
        })
        .filter(|h| !h.is_empty())?;
    let proto = match forwarded("x-forwarded-proto").as_deref() {
        Some("https") => "https",
        _ => "http",
    };
    Some(format!("{proto}://{host}"))
}

async fn serve(state: &SharedState, token: Option<String>, headers: &HeaderMap) -> Response {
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
    let base = base_url(headers, state.config.trust_proxy);
    let legacy = needs_legacy_download(headers);
    let config = match build_config(state, base.as_deref(), legacy).await {
        Ok(c) => c,
        Err(e) => {
            tracing::error!("config generation failed: {e:#}");
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                "config generation failed",
            )
                .into_response();
        }
    };
    let body = match serde_json::to_string_pretty(&config) {
        Ok(b) => b,
        Err(_) => {
            return (StatusCode::INTERNAL_SERVER_ERROR, "serialization failed").into_response()
        }
    };
    (
        StatusCode::OK,
        [
            (
                header::CONTENT_TYPE,
                "application/json; charset=utf-8".to_string(),
            ),
            (header::CACHE_CONTROL, "no-store".to_string()),
            (
                header::HeaderName::from_static("profile-title"),
                "singbox-sub-hub".to_string(),
            ),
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

async fn build_config(
    state: &SharedState,
    base_url: Option<&str>,
    legacy_rule_set_download: bool,
) -> anyhow::Result<Value> {
    let settings = db::load_settings(&state.pool).await?;
    let nodes = refresh::collect_nodes(&state.pool, &settings).await?;
    Ok(crate::singbox::generate_with(
        &nodes,
        &settings,
        base_url,
        legacy_rule_set_download,
    ))
}

/// Pre-1.14 cores reject the `http_client` rule-set option, so they keep the
/// legacy `download_detour` field. 1.14+ deprecates that field (removed in
/// 1.16), so anything else — including unknown clients — gets `http_client`.
fn needs_legacy_download(headers: &HeaderMap) -> bool {
    singbox_core_version(headers).is_some_and(|v| v < (1, 14))
}

/// sing-box core version advertised in the client's User-Agent, e.g.
/// `SFA (sing-box 1.12.3; language zh_CN)` or `sing-box/1.14.0`.
fn singbox_core_version(headers: &HeaderMap) -> Option<(u64, u64)> {
    let ua = headers.get(header::USER_AGENT)?.to_str().ok()?;
    let mut rest = ua;
    while let Some(pos) = rest.find("sing-box") {
        rest = &rest[pos + "sing-box".len()..];
        let digits = rest.trim_start_matches([' ', '/']);
        if let Some(version) = parse_major_minor(digits) {
            return Some(version);
        }
    }
    None
}

fn parse_major_minor(s: &str) -> Option<(u64, u64)> {
    let (major, rest) = s.split_once('.')?;
    let minor: String = rest.chars().take_while(|c| c.is_ascii_digit()).collect();
    Some((major.parse().ok()?, minor.parse().ok()?))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn legacy_for(ua: &str) -> bool {
        let mut headers = HeaderMap::new();
        headers.insert(header::USER_AGENT, ua.parse().unwrap());
        needs_legacy_download(&headers)
    }

    #[test]
    fn legacy_download_only_for_pre_1_14_cores() {
        assert!(legacy_for("SFA (sing-box 1.12.3; language zh_CN)"));
        assert!(legacy_for("SFA (sing-box 1.13.0; language en_US)"));
        assert!(legacy_for("sing-box/1.13.9"));
        assert!(!legacy_for("SFA (sing-box 1.14.0; language zh_CN)"));
        assert!(!legacy_for("sing-box/1.16.0"));
        assert!(!legacy_for("sing-box 2.0.1"));
        assert!(!legacy_for("sing-box/1.14.0-beta.1"));
        // Unknown or absent User-Agent: assume a current core.
        assert!(!legacy_for("Karing/1.2.3"));
        assert!(!legacy_for("curl/8.0"));
        assert!(!legacy_for("sing-box"));
        assert!(!legacy_for("sing-box/abc"));
        assert!(!needs_legacy_download(&HeaderMap::new()));
    }

    #[test]
    fn core_version_parses_first_valid_marker() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::USER_AGENT,
            "SFA (sing-box 1.12.3; language zh_CN)".parse().unwrap(),
        );
        assert_eq!(singbox_core_version(&headers), Some((1, 12)));
    }
}
