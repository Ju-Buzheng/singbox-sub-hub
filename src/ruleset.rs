//! Public rule-set mirror. Clients download `.srs` files from this hub instead
//! of GitHub raw, which CN networks cannot reach without a working proxy — and
//! at sing-box startup no proxy exists yet, so a remote GitHub rule-set makes
//! the whole service fail to start. Upstream copies are cached on disk and
//! refreshed at most every `REFRESH_SECS`; a stale cache is served when every
//! upstream candidate fails.

use axum::extract::{Path, State};
use axum::http::{header, StatusCode};
use axum::response::{IntoResponse, Response};
use axum::routing::get;
use axum::Router;
use std::path::PathBuf;

use crate::state::SharedState;

const REFRESH_SECS: u64 = 7 * 24 * 3600;

/// (tag, upstream repo, file name) — the only tags clients may request.
const SETS: &[(&str, &str, &str)] = &[
    ("geosite-cn", "sing-geosite", "geosite-cn.srs"),
    ("geoip-cn", "sing-geoip", "geoip-cn.srs"),
    (
        "geosite-category-ads-all",
        "sing-geosite",
        "geosite-category-ads-all.srs",
    ),
];

pub fn router() -> Router<SharedState> {
    Router::new().route("/ruleset/{file}", get(serve))
}

fn cache_dir(state: &SharedState) -> PathBuf {
    PathBuf::from(&state.config.database_path)
        .parent()
        .map(|p| p.to_path_buf())
        .unwrap_or_else(|| PathBuf::from("."))
        .join("rulesets")
}

async fn serve(State(state): State<SharedState>, Path(file): Path<String>) -> Response {
    let tag = match file.strip_suffix(".srs") {
        Some(t) => t,
        None => return not_found(),
    };
    let Some((_, repo, name)) = SETS.iter().find(|(t, _, _)| *t == tag) else {
        return not_found();
    };
    let dir = cache_dir(&state);
    let path = dir.join(format!("{tag}.srs"));
    let fresh = tokio::fs::metadata(&path)
        .await
        .ok()
        .and_then(|m| m.modified().ok())
        .and_then(|t| t.elapsed().ok())
        .map(|e| e.as_secs() < REFRESH_SECS)
        .unwrap_or(false);
    if !fresh {
        if let Some(bytes) = fetch_upstream(&state, repo, name).await {
            let _ = tokio::fs::create_dir_all(&dir).await;
            let tmp = dir.join(format!("{tag}.srs.tmp"));
            if tokio::fs::write(&tmp, &bytes).await.is_ok() {
                let _ = tokio::fs::rename(&tmp, &path).await;
            }
        }
    }
    match tokio::fs::read(&path).await {
        Ok(bytes) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, "application/octet-stream"),
                (header::CACHE_CONTROL, "public, max-age=86400"),
            ],
            bytes,
        )
            .into_response(),
        Err(_) => (
            StatusCode::BAD_GATEWAY,
            "rule-set unavailable: no cache and every upstream failed",
        )
            .into_response(),
    }
}

/// GitHub raw first, then CDN mirrors that are usually reachable from CN.
async fn fetch_upstream(state: &SharedState, repo: &str, name: &str) -> Option<Vec<u8>> {
    let urls = [
        format!("https://raw.githubusercontent.com/SagerNet/{repo}/rule-set/{name}"),
        format!("https://cdn.jsdelivr.net/gh/SagerNet/{repo}@rule-set/{name}"),
        format!("https://testingcf.jsdelivr.net/gh/SagerNet/{repo}@rule-set/{name}"),
    ];
    for url in urls {
        let Ok(resp) = state.http.get(&url).send().await else {
            continue;
        };
        if !resp.status().is_success() {
            continue;
        }
        if let Ok(bytes) = resp.bytes().await {
            if !bytes.is_empty() {
                return Some(bytes.to_vec());
            }
        }
    }
    None
}

fn not_found() -> Response {
    (StatusCode::NOT_FOUND, "unknown rule-set").into_response()
}
