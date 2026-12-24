//! Admin JSON API (session-cookie protected) + login/setup/status.

use axum::extract::{ConnectInfo, Path, Request, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::middleware;
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post, put};
use axum::{Json, Router};
use serde::Deserialize;
use serde_json::json;
use std::net::SocketAddr;

use crate::auth;
use crate::db;
use crate::error::{ApiError, ApiResult};
use crate::models::{Settings, SubscriptionInput};
use crate::refresh;
use crate::state::SharedState;

pub fn router(state: SharedState) -> Router<SharedState> {
    let public: Router<SharedState> = Router::new()
        .route("/status", get(status))
        .route("/setup", post(setup))
        .route("/login", post(login));

    let change_pw_route = post(change_admin_pw);
    let protected: Router<SharedState> = Router::new()
        .route("/logout", post(logout))
        .route("/me", get(me))
        .route("/account/password", change_pw_route)
        .route("/account/username", post(change_admin_username))
        .route("/account/profile", put(update_profile))
        .route("/subscriptions", get(list_subs).post(create_sub))
        .route("/subscriptions/{id}", put(update_sub).delete(delete_sub))
        .route("/subscriptions/{id}/refresh", post(refresh_sub))
        .route("/refresh-all", post(refresh_all))
        .route("/nodes", get(list_nodes))
        .route("/nodes/{id}", get(node_detail))
        .route("/settings", get(get_settings).put(put_settings))
        .route("/preview", get(preview))
        .route("/tokens", get(list_tokens).post(create_token))
        .route("/tokens/{id}/rotate", post(rotate_token))
        .route("/tokens/{id}", axum::routing::delete(delete_token))
        .route_layer(middleware::from_fn_with_state(state.clone(), require_admin));

    Router::new().nest("/api", public.merge(protected))
}

// ---------- auth middleware ----------

async fn require_admin(
    State(state): State<SharedState>,
    req: Request,
    next: middleware::Next,
) -> Response {
    let token = req
        .headers()
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| auth::cookie_value(c, auth::SESSION_COOKIE));
    let valid = match token {
        Some(t) => session_valid(&state, &t).await.unwrap_or(false),
        None => false,
    };
    if !valid {
        return ApiError::unauthorized("authentication required").into_response();
    }
    next.run(req).await
}

async fn session_valid(state: &SharedState, token: &str) -> anyhow::Result<bool> {
    let hash = auth::sha256_hex(token);
    let row = sqlx::query("SELECT expires_at FROM sessions WHERE token_hash = ?")
        .bind(&hash)
        .fetch_optional(&state.pool)
        .await?;
    use sqlx::Row;
    Ok(match row {
        Some(r) => r.try_get::<i64, _>("expires_at")? > db::now(),
        None => false,
    })
}

async fn create_session(state: &SharedState) -> anyhow::Result<(String, i64)> {
    let token = auth::random_token();
    let ttl = state.config.session_ttl_hours * 3600;
    let now = db::now();
    sqlx::query("INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)")
        .bind(auth::sha256_hex(&token))
        .bind(now)
        .bind(now + ttl)
        .execute(&state.pool)
        .await?;
    // Prune expired sessions opportunistically.
    sqlx::query("DELETE FROM sessions WHERE expires_at <= ?")
        .bind(now)
        .execute(&state.pool)
        .await?;
    Ok((token, ttl))
}

fn client_ip(headers: &HeaderMap, conn: Option<&SocketAddr>, trust_proxy: bool) -> String {
    if trust_proxy {
        if let Some(xff) = headers.get("x-forwarded-for").and_then(|v| v.to_str().ok()) {
            if let Some(first) = xff.split(',').next() {
                let first = first.trim();
                if !first.is_empty() {
                    return first.to_string();
                }
            }
        }
    }
    conn.map(|a| a.ip().to_string())
        .unwrap_or_else(|| "unknown".into())
}

// ---------- public handlers ----------

async fn admin_exists(state: &SharedState) -> anyhow::Result<bool> {
    let row = sqlx::query("SELECT id FROM admin WHERE id = 1")
        .fetch_optional(&state.pool)
        .await?;
    Ok(row.is_some())
}

async fn status(
    State(state): State<SharedState>,
    req: Request,
) -> ApiResult<Json<serde_json::Value>> {
    let authed = match req
        .headers()
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| auth::cookie_value(c, auth::SESSION_COOKIE))
    {
        Some(t) => session_valid(&state, &t).await.unwrap_or(false),
        None => false,
    };
    Ok(Json(json!({
        "initialized": admin_exists(&state).await?,
        "authenticated": authed,
        "version": env!("CARGO_PKG_VERSION"),
    })))
}

#[derive(Deserialize)]
struct SetupInput {
    username: String,
    password: String,
}

async fn setup(
    State(state): State<SharedState>,
    Json(input): Json<SetupInput>,
) -> ApiResult<Response> {
    if admin_exists(&state).await? {
        return Err(ApiError(
            StatusCode::CONFLICT,
            "admin already initialized".into(),
        ));
    }
    let SetupInput {
        username,
        password: pw,
    } = input;
    validate_credentials(&username, &pw)?;
    let hash = auth::hash_password(&pw).map_err(ApiError::from)?;
    sqlx::query("INSERT INTO admin (id, username, password_hash) VALUES (1, ?, ?)")
        .bind(username.trim())
        .bind(hash)
        .execute(&state.pool)
        .await?;
    let (token, ttl) = create_session(&state).await?;
    Ok((
        StatusCode::CREATED,
        [(
            header::SET_COOKIE,
            auth::session_cookie(&token, ttl, state.config.cookie_secure),
        )],
        Json(json!({"ok": true})),
    )
        .into_response())
}

fn validate_username(username: &str) -> ApiResult<()> {
    if username.trim().is_empty() || username.trim().len() > 64 {
        return Err(ApiError::bad_request("username must be 1-64 characters"));
    }
    Ok(())
}

fn validate_credentials(username: &str, pw: &str) -> ApiResult<()> {
    validate_username(username)?;
    if pw.len() < 8 {
        return Err(ApiError::bad_request(
            "password must be at least 8 characters",
        ));
    }
    Ok(())
}

#[derive(Deserialize)]
struct LoginInput {
    username: String,
    password: String,
}

async fn login(
    State(state): State<SharedState>,
    conn: ConnectInfo<SocketAddr>,
    headers: HeaderMap,
    Json(input): Json<LoginInput>,
) -> ApiResult<Response> {
    let ip = client_ip(&headers, Some(&conn.0), state.config.trust_proxy);
    if !state.limiter.check_and_record(&ip) {
        return Err(ApiError(
            StatusCode::TOO_MANY_REQUESTS,
            "too many login attempts, try again later".into(),
        ));
    }
    use sqlx::Row;
    let row = sqlx::query("SELECT username, password_hash FROM admin WHERE id = 1")
        .fetch_optional(&state.pool)
        .await?;
    let ok = match &row {
        Some(r) => {
            let username: String = r.try_get("username")?;
            let hash: String = r.try_get("password_hash")?;
            username == input.username.trim() && auth::verify_password(&input.password, &hash)
        }
        None => false,
    };
    if !ok {
        return Err(ApiError::unauthorized("invalid username or password"));
    }
    state.limiter.clear(&ip);
    let (token, ttl) = create_session(&state).await?;
    Ok((
        [(
            header::SET_COOKIE,
            auth::session_cookie(&token, ttl, state.config.cookie_secure),
        )],
        Json(json!({"ok": true})),
    )
        .into_response())
}

// ---------- session/account handlers ----------

async fn logout(State(state): State<SharedState>, req: Request) -> ApiResult<Response> {
    if let Some(t) = req
        .headers()
        .get(header::COOKIE)
        .and_then(|v| v.to_str().ok())
        .and_then(|c| auth::cookie_value(c, auth::SESSION_COOKIE))
    {
        sqlx::query("DELETE FROM sessions WHERE token_hash = ?")
            .bind(auth::sha256_hex(&t))
            .execute(&state.pool)
            .await?;
    }
    Ok((
        [(
            header::SET_COOKIE,
            auth::expired_cookie(state.config.cookie_secure),
        )],
        Json(json!({"ok": true})),
    )
        .into_response())
}

async fn me(State(state): State<SharedState>) -> ApiResult<Json<serde_json::Value>> {
    use sqlx::Row;
    let row = sqlx::query("SELECT username, nickname, avatar FROM admin WHERE id = 1")
        .fetch_optional(&state.pool)
        .await?;
    match row {
        Some(r) => Ok(Json(json!({
            "username": r.try_get::<String, _>("username")?,
            "nickname": r.try_get::<String, _>("nickname")?,
            "avatar": r.try_get::<String, _>("avatar")?,
        }))),
        None => Ok(Json(json!({"username": "", "nickname": "", "avatar": ""}))),
    }
}

#[derive(Deserialize)]
struct ProfileInput {
    nickname: String,
    avatar: String,
}

/// Nickname & avatar are cosmetic, so no password re-entry is required.
async fn update_profile(
    State(state): State<SharedState>,
    Json(input): Json<ProfileInput>,
) -> ApiResult<Json<serde_json::Value>> {
    let nickname = input.nickname.trim();
    if nickname.chars().count() > 64 {
        return Err(ApiError::bad_request(
            "nickname must be at most 64 characters",
        ));
    }
    validate_avatar(&input.avatar)?;
    let res = sqlx::query("UPDATE admin SET nickname = ?, avatar = ? WHERE id = 1")
        .bind(nickname)
        .bind(&input.avatar)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::unauthorized("no admin"));
    }
    Ok(Json(
        json!({"ok": true, "nickname": nickname, "avatar": input.avatar}),
    ))
}

/// Avatars are small raster-image data URLs (the UI downscales to 128x128).
fn validate_avatar(avatar: &str) -> ApiResult<()> {
    const MAX_LEN: usize = 300_000; // ~220 KB of image data
    if avatar.is_empty() {
        return Ok(());
    }
    if avatar.len() > MAX_LEN {
        return Err(ApiError::bad_request("avatar is too large"));
    }
    const PREFIXES: [&str; 4] = [
        "data:image/png;base64,",
        "data:image/jpeg;base64,",
        "data:image/webp;base64,",
        "data:image/gif;base64,",
    ];
    if !PREFIXES.iter().any(|p| avatar.starts_with(p)) {
        return Err(ApiError::bad_request(
            "avatar must be a PNG/JPEG/WebP/GIF data URL",
        ));
    }
    Ok(())
}

#[derive(Deserialize)]
struct ChangeUsernameInput {
    current: String,
    username: String,
}

async fn change_admin_username(
    State(state): State<SharedState>,
    Json(input): Json<ChangeUsernameInput>,
) -> ApiResult<Json<serde_json::Value>> {
    use sqlx::Row;
    let row = sqlx::query("SELECT password_hash FROM admin WHERE id = 1")
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| ApiError::unauthorized("no admin"))?;
    let hash: String = row.try_get("password_hash")?;
    if !auth::verify_password(&input.current, &hash) {
        return Err(ApiError::unauthorized("current password is incorrect"));
    }
    validate_username(&input.username)?;
    let username = input.username.trim();
    sqlx::query("UPDATE admin SET username = ? WHERE id = 1")
        .bind(username)
        .execute(&state.pool)
        .await?;
    // Sessions stay valid: the password (the session secret) did not change.
    Ok(Json(json!({"ok": true, "username": username})))
}

#[derive(Deserialize)]
struct ChangePasswordInput {
    current: String,
    new: String,
}

async fn change_admin_pw(
    State(state): State<SharedState>,
    Json(input): Json<ChangePasswordInput>,
) -> ApiResult<Response> {
    use sqlx::Row;
    let row = sqlx::query("SELECT password_hash FROM admin WHERE id = 1")
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| ApiError::unauthorized("no admin"))?;
    let hash: String = row.try_get("password_hash")?;
    if !auth::verify_password(&input.current, &hash) {
        return Err(ApiError::unauthorized("current password is incorrect"));
    }
    if input.new.len() < 8 {
        return Err(ApiError::bad_request(
            "new password must be at least 8 characters",
        ));
    }
    let new_hash = auth::hash_password(&input.new).map_err(ApiError::from)?;
    sqlx::query("UPDATE admin SET password_hash = ? WHERE id = 1")
        .bind(new_hash)
        .execute(&state.pool)
        .await?;
    // Invalidate every session, then issue a fresh one for this client.
    sqlx::query("DELETE FROM sessions")
        .execute(&state.pool)
        .await?;
    let (token, ttl) = create_session(&state).await?;
    Ok((
        [(
            header::SET_COOKIE,
            auth::session_cookie(&token, ttl, state.config.cookie_secure),
        )],
        Json(json!({"ok": true})),
    )
        .into_response())
}

// ---------- subscriptions ----------

async fn list_subs(State(state): State<SharedState>) -> ApiResult<Json<serde_json::Value>> {
    Ok(Json(
        json!({"subscriptions": db::list_subscriptions(&state.pool).await?}),
    ))
}

async fn create_sub(
    State(state): State<SharedState>,
    Json(input): Json<SubscriptionInput>,
) -> ApiResult<Response> {
    input.validate().map_err(ApiError::bad_request)?;
    let id = insert_sub(&state, &input).await?;
    let sub = db::get_subscription(&state.pool, id)
        .await?
        .ok_or_else(|| ApiError::internal("subscription vanished"))?;
    // Best-effort initial refresh; failure is recorded, not fatal.
    let _ = refresh::refresh_one(&state.pool, &state.http, &state.config, &sub).await;
    let sub = db::get_subscription(&state.pool, id).await?.unwrap();
    Ok((StatusCode::CREATED, Json(json!({"subscription": sub}))).into_response())
}

async fn insert_sub(state: &SharedState, input: &SubscriptionInput) -> anyhow::Result<i64> {
    let headers = if input.headers.is_null() {
        json!({})
    } else {
        input.headers.clone()
    };
    let row = sqlx::query(
        "INSERT INTO subscriptions (name, url, enabled, user_agent, headers, include_regex, exclude_regex, refresh_interval)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
    )
    .bind(input.name.trim())
    .bind(input.url.trim())
    .bind(input.enabled as i64)
    .bind(input.user_agent.trim())
    .bind(headers.to_string())
    .bind(input.include_regex.trim())
    .bind(input.exclude_regex.trim())
    .bind(input.refresh_interval)
    .fetch_one(&state.pool)
    .await?;
    use sqlx::Row;
    Ok(row.try_get("id")?)
}

async fn update_sub(
    State(state): State<SharedState>,
    Path(id): Path<i64>,
    Json(input): Json<SubscriptionInput>,
) -> ApiResult<Json<serde_json::Value>> {
    input.validate().map_err(ApiError::bad_request)?;
    if db::get_subscription(&state.pool, id).await?.is_none() {
        return Err(ApiError::not_found("subscription not found"));
    }
    let headers = if input.headers.is_null() {
        json!({})
    } else {
        input.headers.clone()
    };
    sqlx::query(
        "UPDATE subscriptions SET name = ?, url = ?, enabled = ?, user_agent = ?, headers = ?, include_regex = ?, exclude_regex = ?, refresh_interval = ? WHERE id = ?",
    )
    .bind(input.name.trim())
    .bind(input.url.trim())
    .bind(input.enabled as i64)
    .bind(input.user_agent.trim())
    .bind(headers.to_string())
    .bind(input.include_regex.trim())
    .bind(input.exclude_regex.trim())
    .bind(input.refresh_interval)
    .bind(id)
    .execute(&state.pool)
    .await?;
    let sub = db::get_subscription(&state.pool, id).await?.unwrap();
    Ok(Json(json!({"subscription": sub})))
}

async fn delete_sub(
    State(state): State<SharedState>,
    Path(id): Path<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let res = sqlx::query("DELETE FROM subscriptions WHERE id = ?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::not_found("subscription not found"));
    }
    Ok(Json(json!({"ok": true})))
}

async fn refresh_sub(
    State(state): State<SharedState>,
    Path(id): Path<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let sub = db::get_subscription(&state.pool, id)
        .await?
        .ok_or_else(|| ApiError::not_found("subscription not found"))?;
    let result = refresh::refresh_one(&state.pool, &state.http, &state.config, &sub).await;
    let sub = db::get_subscription(&state.pool, id).await?.unwrap();
    match result {
        Ok(_) => Ok(Json(json!({"subscription": sub}))),
        Err(e) => Ok(Json(
            json!({"subscription": sub, "error": format!("{e:#}")}),
        )),
    }
}

async fn refresh_all(State(state): State<SharedState>) -> ApiResult<Json<serde_json::Value>> {
    let subs = db::list_subscriptions(&state.pool).await?;
    let mut errors = Vec::new();
    for sub in subs.iter().filter(|s| s.enabled) {
        if let Err(e) = refresh::refresh_one(&state.pool, &state.http, &state.config, sub).await {
            errors.push(json!({"name": sub.name, "error": format!("{e:#}")}));
        }
    }
    Ok(Json(
        json!({"ok": true, "errors": errors, "subscriptions": db::list_subscriptions(&state.pool).await?}),
    ))
}

// ---------- nodes / settings / preview ----------

async fn list_nodes(State(state): State<SharedState>) -> ApiResult<Json<serde_json::Value>> {
    use sqlx::Row;
    let rows = sqlx::query(
        "SELECT n.id AS id, n.outbound AS outbound, s.name AS sub_name, s.enabled AS enabled
         FROM nodes n JOIN subscriptions s ON s.id = n.subscription_id ORDER BY s.id, n.id",
    )
    .fetch_all(&state.pool)
    .await?;
    let mut nodes = Vec::new();
    for r in &rows {
        let o: serde_json::Value = serde_json::from_str(&r.try_get::<String, _>("outbound")?)?;
        nodes.push(json!({
            "id": r.try_get::<i64, _>("id")?,
            "tag": o["tag"],
            "type": o["type"],
            "server": o["server"],
            "server_port": o["server_port"],
            "subscription": r.try_get::<String, _>("sub_name")?,
            "enabled": r.try_get::<i64, _>("enabled")? != 0,
        }));
    }
    // The Tailscale endpoint is not a parsed node but is part of every served config,
    // so surface it here as well (Nodes page).
    let settings = db::load_settings(&state.pool).await?;
    if settings.tailscale.enabled {
        let host = if settings.tailscale.hostname.is_empty() {
            "tailnet".to_string()
        } else {
            settings.tailscale.hostname.clone()
        };
        nodes.push(json!({
            "id": "tailscale",
            "tag": crate::singbox::TAILSCALE_TAG,
            "type": "tailscale",
            "server": host,
            "server_port": 0,
            "subscription": "",
            "enabled": true,
        }));
    }
    Ok(Json(json!({"nodes": nodes})))
}

/// Per-node detail preview: the redacted outbound (or Tailscale endpoint) JSON.
async fn node_detail(
    State(state): State<SharedState>,
    Path(id): Path<String>,
) -> ApiResult<Json<serde_json::Value>> {
    if id == "tailscale" {
        let settings = db::load_settings(&state.pool).await?;
        if !settings.tailscale.enabled {
            return Err(ApiError::not_found("tailscale endpoint is disabled"));
        }
        let config = crate::singbox::generate(&[], &settings, None);
        let mut ep = config["endpoints"][0].clone();
        crate::singbox::redact_endpoint(&mut ep);
        return Ok(Json(json!({"detail": ep})));
    }
    let id: i64 = id
        .parse()
        .map_err(|_| ApiError::bad_request("invalid node id"))?;
    use sqlx::Row;
    let row = sqlx::query("SELECT outbound FROM nodes WHERE id = ?")
        .bind(id)
        .fetch_optional(&state.pool)
        .await?
        .ok_or_else(|| ApiError::not_found("node not found"))?;
    let mut o: serde_json::Value = serde_json::from_str(&row.try_get::<String, _>("outbound")?)?;
    crate::singbox::redact_outbound(&mut o);
    Ok(Json(json!({"detail": o})))
}

async fn get_settings(State(state): State<SharedState>) -> ApiResult<Json<Settings>> {
    Ok(Json(db::load_settings(&state.pool).await?))
}

async fn put_settings(
    State(state): State<SharedState>,
    Json(settings): Json<Settings>,
) -> ApiResult<Json<Settings>> {
    validate_settings(&settings).map_err(ApiError::bad_request)?;
    db::save_settings(&state.pool, &settings).await?;
    Ok(Json(settings))
}

fn validate_settings(s: &Settings) -> Result<(), String> {
    for re in [&s.include_regex, &s.exclude_regex] {
        if !re.is_empty() {
            regex::Regex::new(re).map_err(|e| format!("invalid regex {re:?}: {e}"))?;
        }
    }
    for cidr in &s.tailscale.subnets {
        validate_cidr(cidr)?;
    }
    for rule in &s.routing.custom_rules {
        if matches!(rule.kind, crate::models::RuleKind::IpCidr) {
            for v in &rule.values {
                validate_cidr(v)?;
            }
        }
    }
    if let Some(url) = Some(&s.tailscale.control_url).filter(|u| !u.is_empty()) {
        if !(url.starts_with("http://") || url.starts_with("https://")) {
            return Err("control_url must be http(s)".into());
        }
    }
    Ok(())
}

fn validate_cidr(cidr: &str) -> Result<(), String> {
    let (ip, prefix) = cidr
        .split_once('/')
        .ok_or_else(|| format!("invalid CIDR {cidr:?}: expected a.b.c.d/nn"))?;
    let ip: std::net::IpAddr = ip.parse().map_err(|_| format!("invalid CIDR IP {ip:?}"))?;
    let prefix: u8 = prefix
        .parse()
        .map_err(|_| format!("invalid CIDR prefix {prefix:?}"))?;
    let max = if ip.is_ipv4() { 32 } else { 128 };
    if prefix > max {
        return Err(format!("invalid CIDR prefix {prefix} for {ip}"));
    }
    Ok(())
}

async fn preview(
    State(state): State<SharedState>,
    headers: axum::http::HeaderMap,
) -> ApiResult<Json<serde_json::Value>> {
    let settings = db::load_settings(&state.pool).await?;
    let nodes = refresh::collect_nodes(&state.pool, &settings).await?;
    let base = crate::sub::base_url(&headers, state.config.trust_proxy);
    let config = crate::singbox::generate(&nodes, &settings, base.as_deref());
    Ok(Json(crate::singbox::redact(&config)))
}

// ---------- tokens ----------

async fn list_tokens(State(state): State<SharedState>) -> ApiResult<Json<serde_json::Value>> {
    Ok(Json(json!({"tokens": db::list_tokens(&state.pool).await?})))
}

#[derive(Deserialize)]
struct TokenInput {
    name: String,
}

async fn create_token(
    State(state): State<SharedState>,
    Json(input): Json<TokenInput>,
) -> ApiResult<Response> {
    if input.name.trim().is_empty() || input.name.trim().len() > 64 {
        return Err(ApiError::bad_request("token name must be 1-64 characters"));
    }
    let token = auth::random_token();
    use sqlx::Row;
    let row = sqlx::query(
        "INSERT INTO tokens (name, token, created_at) VALUES (?, ?, ?) RETURNING id, created_at",
    )
    .bind(input.name.trim())
    .bind(&token)
    .bind(db::now())
    .fetch_one(&state.pool)
    .await?;
    Ok((
        StatusCode::CREATED,
        Json(json!({"token": {"id": row.try_get::<i64, _>("id")?, "name": input.name.trim(), "token": token, "created_at": row.try_get::<i64, _>("created_at")?}})),
    )
        .into_response())
}

async fn rotate_token(
    State(state): State<SharedState>,
    Path(id): Path<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let token = auth::random_token();
    let res = sqlx::query("UPDATE tokens SET token = ? WHERE id = ?")
        .bind(&token)
        .bind(id)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::not_found("token not found"));
    }
    Ok(Json(json!({"ok": true, "token": token})))
}

async fn delete_token(
    State(state): State<SharedState>,
    Path(id): Path<i64>,
) -> ApiResult<Json<serde_json::Value>> {
    let res = sqlx::query("DELETE FROM tokens WHERE id = ?")
        .bind(id)
        .execute(&state.pool)
        .await?;
    if res.rows_affected() == 0 {
        return Err(ApiError::not_found("token not found"));
    }
    Ok(Json(json!({"ok": true})))
}
