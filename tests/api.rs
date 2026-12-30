//! End-to-end API tests: admin auth, rate limiting, subscription tokens,
//! upstream fetch/parse/cache and sing-box config serving.

use axum::body::Body;
use axum::extract::ConnectInfo;
use axum::http::{header, Request, StatusCode};
use axum::{Extension, Router};
use base64::Engine;
use serde_json::{json, Value};
use singbox_sub_hub::config::AppConfig;
use singbox_sub_hub::state::{AppState, SharedState};
use singbox_sub_hub::{bootstrap_admin, build_router, db};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use tower::ServiceExt;

fn test_config() -> AppConfig {
    AppConfig {
        bind: "127.0.0.1:0".into(),
        database_path: String::new(),
        cookie_secure: false,
        session_ttl_hours: 168,
        trust_proxy: false,
        admin_username: None,
        admin_password: None,
        admin_password_hash: None,
        default_user_agent: "test-agent".into(),
        fetch_timeout_secs: 5,
    }
}

async fn test_app() -> (Router, SharedState, tempfile::TempDir) {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("test.db");
    let pool = db::connect(path.to_str().unwrap()).await.unwrap();
    let state = AppState::new(pool, test_config()).unwrap();
    let app = build_router(state.clone()).layer(Extension(ConnectInfo(
        std::net::SocketAddr::from(([127, 0, 0, 1], 40000)),
    )));
    (app, state, dir)
}

async fn send(app: &Router, req: Request<Body>) -> axum::response::Response {
    app.clone().oneshot(req).await.unwrap()
}

async fn body_json(resp: axum::response::Response) -> Value {
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    serde_json::from_slice(&bytes).unwrap()
}

async fn body_text(resp: axum::response::Response) -> String {
    let bytes = axum::body::to_bytes(resp.into_body(), usize::MAX)
        .await
        .unwrap();
    String::from_utf8(bytes.to_vec()).unwrap()
}

fn json_req(method: &str, uri: &str, body: Value, cookie: Option<&str>) -> Request<Body> {
    let mut b = Request::builder()
        .method(method)
        .uri(uri)
        .header(header::CONTENT_TYPE, "application/json");
    if let Some(c) = cookie {
        b = b.header(header::COOKIE, c);
    }
    b.body(Body::from(body.to_string())).unwrap()
}

fn get_req(uri: &str, cookie: Option<&str>) -> Request<Body> {
    let mut b = Request::builder().uri(uri);
    if let Some(c) = cookie {
        b = b.header(header::COOKIE, c);
    }
    b.body(Body::empty()).unwrap()
}

fn session_cookie(resp: &axum::response::Response) -> String {
    let set = resp
        .headers()
        .get(header::SET_COOKIE)
        .expect("set-cookie header")
        .to_str()
        .unwrap();
    let first = set.split(';').next().unwrap();
    assert!(
        first.starts_with("sbh_session="),
        "unexpected cookie: {set}"
    );
    assert!(set.contains("HttpOnly"));
    assert!(set.contains("SameSite=Lax"));
    first.to_string()
}

async fn setup_admin(app: &Router) -> String {
    let resp = send(
        app,
        json_req(
            "POST",
            "/api/setup",
            json!({"username": "admin", "password": "long-password-1"}),
            None,
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::CREATED);
    session_cookie(&resp)
}

async fn login(app: &Router, pw: &str) -> axum::response::Response {
    send(
        app,
        json_req(
            "POST",
            "/api/login",
            json!({"username": "admin", "password": pw}),
            None,
        ),
    )
    .await
}

// ---------- admin auth ----------

#[tokio::test]
async fn setup_login_session_logout() {
    let (app, _state, _dir) = test_app().await;

    // status before setup
    let v = body_json(send(&app, get_req("/api/status", None)).await).await;
    assert_eq!(v["initialized"], false);
    assert_eq!(v["authenticated"], false);

    // protected route without session
    let resp = send(&app, get_req("/api/subscriptions", None)).await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);

    let cookie = setup_admin(&app).await;

    // duplicate setup refused
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/setup",
            json!({"username": "x", "password": "long-password-2"}),
            None,
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::CONFLICT);

    // me with session
    let v = body_json(send(&app, get_req("/api/me", Some(&cookie))).await).await;
    assert_eq!(v["username"], "admin");

    // status reflects auth
    let v = body_json(send(&app, get_req("/api/status", Some(&cookie))).await).await;
    assert_eq!(v["initialized"], true);
    assert_eq!(v["authenticated"], true);

    // wrong password
    let resp = login(&app, "wrong-password").await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);

    // correct login issues a new session
    let resp = login(&app, "long-password-1").await;
    assert_eq!(resp.status(), StatusCode::OK);
    let cookie2 = session_cookie(&resp);
    assert_ne!(cookie, cookie2);

    // logout kills the session
    let resp = send(
        &app,
        json_req("POST", "/api/logout", json!({}), Some(&cookie2)),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let resp = send(&app, get_req("/api/me", Some(&cookie2))).await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);

    // forged cookie rejected
    let resp = send(&app, get_req("/api/me", Some("sbh_session=forged"))).await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn login_rate_limited() {
    let (app, _state, _dir) = test_app().await;
    setup_admin(&app).await;
    for _ in 0..5 {
        let resp = login(&app, "wrong-password").await;
        assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
    }
    // 6th attempt within the window is rate limited, even with the right password
    let resp = login(&app, "long-password-1").await;
    assert_eq!(resp.status(), StatusCode::TOO_MANY_REQUESTS);
}

#[tokio::test]
async fn short_password_rejected_and_change_invalidates_sessions() {
    let (app, _state, _dir) = test_app().await;
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/setup",
            json!({"username": "admin", "password": "short"}),
            None,
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::BAD_REQUEST);

    let cookie_a = setup_admin(&app).await;
    let cookie_b = session_cookie(&login(&app, "long-password-1").await);

    // wrong current password
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/account/password",
            json!({"current": "nope", "new": "new-long-pw-2"}),
            Some(&cookie_a),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);

    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/account/password",
            json!({"current": "long-password-1", "new": "new-long-pw-2"}),
            Some(&cookie_a),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let cookie_new = session_cookie(&resp);

    // old sessions invalidated
    assert_eq!(
        send(&app, get_req("/api/me", Some(&cookie_a)))
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        send(&app, get_req("/api/me", Some(&cookie_b)))
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        send(&app, get_req("/api/me", Some(&cookie_new)))
            .await
            .status(),
        StatusCode::OK
    );

    // old password no longer works, new one does
    assert_eq!(
        login(&app, "long-password-1").await.status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(login(&app, "new-long-pw-2").await.status(), StatusCode::OK);
}

#[tokio::test]
async fn change_username_requires_password_and_updates_login() {
    let (app, _state, _dir) = test_app().await;
    let cookie = setup_admin(&app).await;

    // wrong current password
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/account/username",
            json!({"current": "nope", "username": "boss"}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);

    // invalid usernames
    for name in [json!(""), json!("   "), json!("x".repeat(65))] {
        let resp = send(
            &app,
            json_req(
                "POST",
                "/api/account/username",
                json!({"current": "long-password-1", "username": name}),
                Some(&cookie),
            ),
        )
        .await;
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }

    // success (trimmed); existing session stays valid
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/account/username",
            json!({"current": "long-password-1", "username": "  boss  "}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(body_json(resp).await["username"], "boss");
    let v = body_json(send(&app, get_req("/api/me", Some(&cookie))).await).await;
    assert_eq!(v["username"], "boss");

    // old username no longer works, new one does
    assert_eq!(
        login(&app, "long-password-1").await.status(),
        StatusCode::UNAUTHORIZED
    );
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/login",
            json!({"username": "boss", "password": "long-password-1"}),
            None,
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);

    // endpoint requires a session
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/account/username",
            json!({"current": "long-password-1", "username": "x"}),
            None,
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn profile_nickname_and_avatar() {
    let (app, _state, _dir) = test_app().await;
    let cookie = setup_admin(&app).await;

    // defaults after migration
    let v = body_json(send(&app, get_req("/api/me", Some(&cookie))).await).await;
    assert_eq!(v["nickname"], "");
    assert_eq!(v["avatar"], "");

    // set nickname (trimmed) + avatar data URL
    let avatar = "data:image/webp;base64,AAAA";
    let resp = send(
        &app,
        json_req(
            "PUT",
            "/api/account/profile",
            json!({"nickname": " 小菊 ", "avatar": avatar}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(body_json(resp).await["nickname"], "小菊");
    let v = body_json(send(&app, get_req("/api/me", Some(&cookie))).await).await;
    assert_eq!(v["nickname"], "小菊");
    assert_eq!(v["avatar"], avatar);

    // invalid nicknames / avatars
    for bad in [
        json!({"nickname": "x".repeat(65), "avatar": ""}),
        json!({"nickname": "ok", "avatar": "https://evil.example.com/a.png"}),
        json!({"nickname": "ok", "avatar": "data:image/svg+xml;base64,AAAA"}),
        json!({"nickname": "ok", "avatar": format!("data:image/png;base64,{}", "A".repeat(300_000))}),
    ] {
        let resp = send(
            &app,
            json_req("PUT", "/api/account/profile", bad, Some(&cookie)),
        )
        .await;
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }

    // clearing both fields
    let resp = send(
        &app,
        json_req(
            "PUT",
            "/api/account/profile",
            json!({"nickname": "", "avatar": ""}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let v = body_json(send(&app, get_req("/api/me", Some(&cookie))).await).await;
    assert_eq!(v["nickname"], "");
    assert_eq!(v["avatar"], "");

    // endpoint requires a session
    let resp = send(
        &app,
        json_req(
            "PUT",
            "/api/account/profile",
            json!({"nickname": "x", "avatar": ""}),
            None,
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn env_bootstrap_admin() {
    let dir = tempfile::tempdir().unwrap();
    let pool = db::connect(dir.path().join("t.db").to_str().unwrap())
        .await
        .unwrap();
    let mut config = test_config();
    config.admin_username = Some("envadmin".into());
    config.admin_password = Some("env-password-123".into());
    let state = AppState::new(pool, config).unwrap();
    bootstrap_admin(&state).await.unwrap();
    let app = build_router(state.clone()).layer(Extension(ConnectInfo(
        std::net::SocketAddr::from(([127, 0, 0, 1], 40000)),
    )));
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/login",
            json!({"username": "envadmin", "password": "env-password-123"}),
            None,
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
}

// ---------- subscription token auth ----------

async fn create_token(app: &Router, cookie: &str, name: &str) -> Value {
    let resp = send(
        app,
        json_req("POST", "/api/tokens", json!({"name": name}), Some(cookie)),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::CREATED);
    body_json(resp).await["token"].clone()
}

#[tokio::test]
async fn ruleset_mirror_serves_cache_and_rejects_unknown() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("test.db");
    let pool = db::connect(path.to_str().unwrap()).await.unwrap();
    let mut cfg = test_config();
    cfg.database_path = path.to_str().unwrap().into();
    let state = AppState::new(pool, cfg).unwrap();
    let app = build_router(state.clone()).layer(Extension(ConnectInfo(
        std::net::SocketAddr::from(([127, 0, 0, 1], 40000)),
    )));

    assert_eq!(
        send(&app, get_req("/ruleset/nope.srs", None))
            .await
            .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        send(&app, get_req("/ruleset/geosite-cn.txt", None))
            .await
            .status(),
        StatusCode::NOT_FOUND
    );

    // a fresh on-disk cache is served without contacting any upstream
    let cache = dir.path().join("rulesets");
    tokio::fs::create_dir_all(&cache).await.unwrap();
    tokio::fs::write(cache.join("geosite-cn.srs"), b"srs-bytes")
        .await
        .unwrap();
    let resp = send(&app, get_req("/ruleset/geosite-cn.srs", None)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(
        resp.headers().get(header::CONTENT_TYPE).unwrap(),
        "application/octet-stream"
    );
    assert_eq!(body_text(resp).await, "srs-bytes");
}

#[tokio::test]
async fn subscription_auth_matrix() {
    let (app, _state, _dir) = test_app().await;
    let cookie = setup_admin(&app).await;
    let tok = create_token(&app, &cookie, "Pixel Phone").await;
    let token = tok["token"].as_str().unwrap();

    // no auth
    assert_eq!(
        send(&app, get_req("/sub", None)).await.status(),
        StatusCode::UNAUTHORIZED
    );

    // path token
    let resp = send(&app, get_req(&format!("/sub/{token}"), None)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(
        resp.headers().get(header::CONTENT_TYPE).unwrap(),
        "application/json; charset=utf-8"
    );
    assert_eq!(
        resp.headers().get(header::CACHE_CONTROL).unwrap(),
        "no-store"
    );
    assert!(resp.headers().get("profile-title").is_some());
    assert!(resp.headers().get("subscription-userinfo").is_some());
    let config: Value = serde_json::from_str(&body_text(resp).await).unwrap();
    assert_eq!(config["route"]["final"], "proxy");

    // rule-sets and profile refresh bypass the proxy via the request's own origin
    let req = Request::builder()
        .uri(format!("/sub/{token}"))
        .header(header::HOST, "hub.example.com")
        .body(Body::empty())
        .unwrap();
    let config: Value = serde_json::from_str(&body_text(send(&app, req).await).await).unwrap();
    assert_eq!(
        config["route"]["rule_set"][0]["url"],
        "http://hub.example.com/ruleset/geosite-cn.srs"
    );
    assert!(config["route"]["rules"]
        .as_array()
        .unwrap()
        .iter()
        .any(|r| r["domain_suffix"] == json!(["hub.example.com"]) && r["outbound"] == "direct"));

    // query token
    assert_eq!(
        send(&app, get_req(&format!("/sub?token={token}"), None))
            .await
            .status(),
        StatusCode::OK
    );

    // basic auth (password = token)
    let basic = base64::engine::general_purpose::STANDARD.encode(format!("sub:{token}"));
    let req = Request::builder()
        .uri("/sub")
        .header(header::AUTHORIZATION, format!("Basic {basic}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, req).await.status(), StatusCode::OK);

    // bearer
    let req = Request::builder()
        .uri("/sub")
        .header(header::AUTHORIZATION, format!("Bearer {token}"))
        .body(Body::empty())
        .unwrap();
    assert_eq!(send(&app, req).await.status(), StatusCode::OK);

    // wrong token
    assert_eq!(
        send(&app, get_req("/sub/not-a-real-token", None))
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );

    // rotate: old rejected, new accepted
    let id = tok["id"].as_i64().unwrap();
    let resp = send(
        &app,
        json_req(
            "POST",
            &format!("/api/tokens/{id}/rotate"),
            json!({}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let new_token = body_json(resp).await["token"].as_str().unwrap().to_string();
    assert_ne!(new_token, token);
    assert_eq!(
        send(&app, get_req(&format!("/sub/{token}"), None))
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        send(&app, get_req(&format!("/sub/{new_token}"), None))
            .await
            .status(),
        StatusCode::OK
    );

    // revoke
    let resp = send(
        &app,
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/tokens/{id}"))
            .header(header::COOKIE, &cookie)
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(
        send(&app, get_req(&format!("/sub/{new_token}"), None))
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );

    // token endpoints require admin session
    assert_eq!(
        send(&app, get_req("/api/tokens", None)).await.status(),
        StatusCode::UNAUTHORIZED
    );
}

#[tokio::test]
async fn subscription_rule_set_download_matches_client_core() {
    let (app, _state, _dir) = test_app().await;
    let cookie = setup_admin(&app).await;
    let tok = create_token(&app, &cookie, "Pixel Phone").await;
    let token = tok["token"].as_str().unwrap();

    // Pre-1.14 cores reject `http_client`; 1.14+ deprecates `download_detour`
    // (removed in 1.16). Unknown clients get the current format.
    for (ua, legacy) in [
        ("SFA (sing-box 1.12.3; language zh_CN)", true),
        ("SFA (sing-box 1.13.0; language zh_CN)", true),
        ("SFA (sing-box 1.14.0; language zh_CN)", false),
        ("sing-box/1.16.0", false),
        ("Karing/1.0", false),
        ("", false),
    ] {
        let req = Request::builder()
            .uri(format!("/sub/{token}"))
            .header(header::USER_AGENT, ua)
            .body(Body::empty())
            .unwrap();
        let resp = send(&app, req).await;
        assert_eq!(resp.status(), StatusCode::OK, "ua={ua}");
        let config: Value = serde_json::from_str(&body_text(resp).await).unwrap();
        let sets = config["route"]["rule_set"].as_array().unwrap();
        assert!(!sets.is_empty(), "ua={ua}");
        for r in sets {
            if legacy {
                assert_eq!(r["download_detour"], "direct", "ua={ua}");
                assert!(r.get("http_client").is_none(), "ua={ua}");
            } else {
                assert_eq!(r["http_client"]["detour"], "direct", "ua={ua}");
                assert!(r.get("download_detour").is_none(), "ua={ua}");
            }
        }
    }
}

// ---------- upstream pipeline ----------

const URI_LIST: &str = "ss://YWVzLTI1Ni1nY206c3Nwdw@ss.example.com:8388#SS%20HK\nvless://uuid-1@vl.example.com:443?type=ws&path=%2Fws&security=tls&sni=vl.example.com#VL\nvmess://eyJhZGQiOiJ2bS5leGFtcGxlLmNvbSIsInBvcnQiOiI0NDMiLCJpZCI6InV1aWQtdm0iLCJhaWQiOiIwIiwibmV0IjoidGNwIiwicHMiOiJWTSIsInNjeSI6ImF1dG8ifQ==\ntrojan://tjpw@tj.example.com:443?sni=tj.example.com#TJ\nhysteria2://hypw@hy.example.com:8443?sni=hy.example.com#HY2";

const CLASH_YAML: &str = r#"proxies:
  - name: ClashSS
    type: ss
    server: css.example.com
    port: 8388
    cipher: aes-256-gcm
    password: csspw
  - name: ClashTJ
    type: trojan
    server: ctj.example.com
    port: 443
    password: ctjpw
"#;

/// Mock upstream: /b64 (base64 URI list), /yaml (Clash), switchable failure.
async fn mock_upstream() -> (String, Arc<AtomicBool>) {
    let fail = Arc::new(AtomicBool::new(false));
    let fail2 = fail.clone();
    let upstream = Router::new()
        .route(
            "/b64",
            axum::routing::get(move || {
                let fail = fail2.clone();
                async move {
                    if fail.load(Ordering::SeqCst) {
                        return (StatusCode::INTERNAL_SERVER_ERROR, "boom".to_string());
                    }
                    (
                        StatusCode::OK,
                        base64::engine::general_purpose::STANDARD.encode(URI_LIST),
                    )
                }
            }),
        )
        .route("/yaml", axum::routing::get(|| async { CLASH_YAML }));
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
    let addr = listener.local_addr().unwrap();
    tokio::spawn(async move {
        axum::serve(listener, upstream).await.unwrap();
    });
    (format!("http://{addr}"), fail)
}

#[tokio::test]
async fn full_pipeline_fetch_parse_generate_serve() {
    let (app, _state, _dir) = test_app().await;
    let cookie = setup_admin(&app).await;
    let (base, fail) = mock_upstream().await;
    let tok = create_token(&app, &cookie, "phone").await;
    let token = tok["token"].as_str().unwrap();

    // add base64 subscription (initial refresh happens inline)
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/subscriptions",
            json!({
                "name": "JMS", "url": format!("{base}/b64"), "refresh_interval": 3600
            }),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::CREATED);
    let sub = body_json(resp).await["subscription"].clone();
    assert_eq!(sub["node_count"], 5);
    assert_eq!(sub["last_status"], "ok");
    let sub_id = sub["id"].as_i64().unwrap();

    // add clash yaml subscription with a filter
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/subscriptions",
            json!({
                "name": "Clash", "url": format!("{base}/yaml"), "include_regex": "^ClashTJ$"
            }),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::CREATED);
    assert_eq!(body_json(resp).await["subscription"]["node_count"], 1);

    // nodes listing
    let v = body_json(send(&app, get_req("/api/nodes", Some(&cookie))).await).await;
    assert_eq!(v["nodes"].as_array().unwrap().len(), 6);

    // per-node detail preview: redacted outbound JSON
    let node_id = v["nodes"][0]["id"].as_i64().unwrap();
    let resp = send(
        &app,
        get_req(&format!("/api/nodes/{node_id}"), Some(&cookie)),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let detail = body_json(resp).await["detail"].clone();
    assert_eq!(detail["tag"], v["nodes"][0]["tag"]);
    assert_eq!(detail["password"], "REDACTED");
    assert!(!detail.to_string().contains("sspw"));
    // auth required, unknown / invalid ids rejected
    assert_eq!(
        send(&app, get_req(&format!("/api/nodes/{node_id}"), None))
            .await
            .status(),
        StatusCode::UNAUTHORIZED
    );
    assert_eq!(
        send(&app, get_req("/api/nodes/99999", Some(&cookie)))
            .await
            .status(),
        StatusCode::NOT_FOUND
    );
    assert_eq!(
        send(&app, get_req("/api/nodes/not-an-id", Some(&cookie)))
            .await
            .status(),
        StatusCode::BAD_REQUEST
    );
    // tailscale detail only exists once enabled
    assert_eq!(
        send(&app, get_req("/api/nodes/tailscale", Some(&cookie)))
            .await
            .status(),
        StatusCode::NOT_FOUND
    );

    // enable tailscale via settings
    let settings = json!({
        "tailscale": {"enabled": true, "hostname": "pixel", "subnets": ["192.168.50.0/24"], "magicdns_suffix": "ts.net"},
        "routing": {"mode": "cn_direct", "block_quic": true}
    });
    let resp = send(
        &app,
        json_req("PUT", "/api/settings", settings, Some(&cookie)),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);

    // tailscale endpoint detail preview
    let resp = send(&app, get_req("/api/nodes/tailscale", Some(&cookie))).await;
    assert_eq!(resp.status(), StatusCode::OK);
    let detail = body_json(resp).await["detail"].clone();
    assert_eq!(detail["type"], "tailscale");
    assert_eq!(detail["hostname"], "pixel");

    // invalid CIDR rejected
    let resp = send(
        &app,
        json_req(
            "PUT",
            "/api/settings",
            json!({"tailscale": {"subnets": ["not-a-cidr"]}}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::BAD_REQUEST);

    // pull config as a client
    let resp = send(&app, get_req(&format!("/sub/{token}"), None)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    let text = body_text(resp).await;
    let config: Value = serde_json::from_str(&text).unwrap();
    assert_eq!(config["endpoints"][0]["type"], "tailscale");
    assert_eq!(config["endpoints"][0]["hostname"], "pixel");
    assert!(config["endpoints"][0].get("auth_key").is_none());
    let obs = config["outbounds"].as_array().unwrap();
    // selector + urltest + 6 nodes + direct
    assert_eq!(obs.len(), 9);
    assert_eq!(obs[0]["type"], "selector");
    assert_eq!(obs[1]["type"], "urltest");
    assert!(obs.iter().any(|o| o["type"] == "hysteria2"));
    assert!(obs.iter().any(|o| o["tag"] == "ClashTJ"));
    assert!(!obs.iter().any(|o| o["tag"] == "ClashSS")); // filtered
                                                         // never leak upstream URLs or credentials of the hub itself
    assert!(!text.contains(&base));
    assert!(!text.contains("long-password-1"));
    assert!(!text.contains(token));
    // modern routing conventions
    assert_eq!(config["route"]["rules"][0]["action"], "sniff");
    assert!(config["route"]["rules"]
        .as_array()
        .unwrap()
        .iter()
        .any(
            |r| r["ip_cidr"] == json!(["100.64.0.0/10", "192.168.50.0/24"])
                && r["outbound"] == "tailscale-ep"
        ));

    // preview redacts secrets
    let preview = body_json(send(&app, get_req("/api/preview", Some(&cookie))).await).await;
    let ptext = preview.to_string();
    assert!(!ptext.contains("sspw"));
    assert!(!ptext.contains("tjpw"));
    assert!(ptext.contains("REDACTED"));

    // upstream failure: refresh records error but cached nodes keep serving
    fail.store(true, Ordering::SeqCst);
    let resp = send(
        &app,
        json_req(
            "POST",
            &format!("/api/subscriptions/{sub_id}/refresh"),
            json!({}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let v = body_json(resp).await;
    assert_eq!(v["subscription"]["last_status"], "error");
    assert!(v["error"].as_str().unwrap().contains("500"));
    let resp = send(&app, get_req(&format!("/sub/{token}"), None)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    let config: Value = serde_json::from_str(&body_text(resp).await).unwrap();
    assert_eq!(config["outbounds"].as_array().unwrap().len(), 9); // cache intact

    // disable subscription: its nodes drop out of the served config
    let resp = send(
        &app,
        json_req(
            "PUT",
            &format!("/api/subscriptions/{sub_id}"),
            json!({
                "name": "JMS", "url": format!("{base}/b64"), "enabled": false
            }),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let config: Value = serde_json::from_str(
        &body_text(send(&app, get_req(&format!("/sub/{token}"), None)).await).await,
    )
    .unwrap();
    // selector + urltest + 1 clash node + direct
    assert_eq!(config["outbounds"].as_array().unwrap().len(), 4);

    // delete subscription cascades nodes
    let resp = send(
        &app,
        Request::builder()
            .method("DELETE")
            .uri(format!("/api/subscriptions/{sub_id}"))
            .header(header::COOKIE, &cookie)
            .body(Body::empty())
            .unwrap(),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::OK);
    let v = body_json(send(&app, get_req("/api/nodes", Some(&cookie))).await).await;
    // 1 Clash node + the enabled Tailscale endpoint
    assert_eq!(v["nodes"].as_array().unwrap().len(), 2);
    assert_eq!(v["nodes"][1]["type"], "tailscale");
    assert_eq!(v["nodes"][1]["tag"], "tailscale-ep");
}

#[tokio::test]
async fn subscription_validation() {
    let (app, _state, _dir) = test_app().await;
    let cookie = setup_admin(&app).await;
    for bad in [
        json!({"name": "", "url": "https://x.example.com"}),
        json!({"name": "x", "url": "ftp://x.example.com"}),
        json!({"name": "x", "url": "https://x.example.com", "include_regex": "(["}),
        json!({"name": "x", "url": "https://x.example.com", "refresh_interval": 5}),
        json!({"name": "x", "url": "https://x.example.com", "headers": "not-an-object"}),
    ] {
        let resp = send(
            &app,
            json_req("POST", "/api/subscriptions", bad, Some(&cookie)),
        )
        .await;
        assert_eq!(resp.status(), StatusCode::BAD_REQUEST);
    }
    // refresh of unknown id
    let resp = send(
        &app,
        json_req(
            "POST",
            "/api/subscriptions/999/refresh",
            json!({}),
            Some(&cookie),
        ),
    )
    .await;
    assert_eq!(resp.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn healthz_and_spa_fallback() {
    let (app, _state, _dir) = test_app().await;
    let resp = send(&app, get_req("/healthz", None)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert_eq!(body_text(resp).await, "ok");
    // unknown non-API path falls back to the embedded index.html
    let resp = send(&app, get_req("/some/spa/route", None)).await;
    assert_eq!(resp.status(), StatusCode::OK);
    assert!(resp
        .headers()
        .get(header::CONTENT_TYPE)
        .unwrap()
        .to_str()
        .unwrap()
        .starts_with("text/html"));
}
