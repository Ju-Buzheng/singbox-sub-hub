//! Admin authentication: argon2 hashing, DB-backed sessions, login rate limiting.

use argon2::password_hash::{
    rand_core::OsRng, PasswordHash, PasswordHasher, PasswordVerifier, SaltString,
};
use argon2::Argon2;
use base64::Engine;
use sha2::{Digest, Sha256};
use std::collections::{HashMap, VecDeque};
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub const SESSION_COOKIE: &str = "sbh_session";

pub fn hash_password(pw: &str) -> anyhow::Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    let hash = Argon2::default()
        .hash_password(pw.as_bytes(), &salt)
        .map_err(|e| anyhow::anyhow!("hash error: {e}"))?;
    Ok(hash.to_string())
}

pub fn verify_password(pw: &str, hash: &str) -> bool {
    match PasswordHash::new(hash) {
        Ok(parsed) => Argon2::default()
            .verify_password(pw.as_bytes(), &parsed)
            .is_ok(),
        Err(_) => false,
    }
}

/// High-entropy URL-safe token (256 bits).
pub fn random_token() -> String {
    use rand::RngCore;
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

pub fn sha256_hex(input: &str) -> String {
    let mut h = Sha256::new();
    h.update(input.as_bytes());
    hex::encode(h.finalize())
}

/// Per-IP sliding-window login rate limiter.
pub struct RateLimiter {
    attempts: Mutex<HashMap<String, VecDeque<Instant>>>,
    max_attempts: usize,
    window: Duration,
}

impl RateLimiter {
    pub fn new(max_attempts: usize, window: Duration) -> Self {
        Self {
            attempts: Mutex::new(HashMap::new()),
            max_attempts,
            window,
        }
    }

    /// Returns false when the IP is over the limit. Records the attempt when allowed.
    pub fn check_and_record(&self, ip: &str) -> bool {
        let mut map = self.attempts.lock().unwrap();
        let now = Instant::now();
        let q = map.entry(ip.to_string()).or_default();
        while q
            .front()
            .map(|t| now.duration_since(*t) > self.window)
            .unwrap_or(false)
        {
            q.pop_front();
        }
        if q.len() >= self.max_attempts {
            return false;
        }
        q.push_back(now);
        // Opportunistic cleanup to bound memory.
        if map.len() > 4096 {
            map.retain(|_, q| {
                q.back()
                    .map(|t| now.duration_since(*t) <= self.window)
                    .unwrap_or(false)
            });
        }
        true
    }

    pub fn clear(&self, ip: &str) {
        self.attempts.lock().unwrap().remove(ip);
    }
}

pub fn session_cookie(token: &str, max_age_secs: i64, secure: bool) -> String {
    let mut c =
        format!("{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age_secs}");
    if secure {
        c.push_str("; Secure");
    }
    c
}

pub fn expired_cookie(secure: bool) -> String {
    let mut c = format!("{SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
    if secure {
        c.push_str("; Secure");
    }
    c
}

pub fn cookie_value(header: &str, name: &str) -> Option<String> {
    header.split(';').find_map(|part| {
        let part = part.trim();
        let (k, v) = part.split_once('=')?;
        if k.trim() == name {
            Some(v.trim().to_string())
        } else {
            None
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn password_roundtrip() {
        let h = hash_password("correct horse").unwrap();
        assert!(h.starts_with("$argon2"));
        assert!(verify_password("correct horse", &h));
        assert!(!verify_password("wrong", &h));
        assert!(!verify_password("x", "not-a-hash"));
    }

    #[test]
    fn tokens_are_unique_and_high_entropy() {
        let a = random_token();
        let b = random_token();
        assert_ne!(a, b);
        assert!(a.len() >= 42);
        assert!(a
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_'));
    }

    #[test]
    fn rate_limit_window() {
        let rl = RateLimiter::new(3, Duration::from_secs(60));
        assert!(rl.check_and_record("1.1.1.1"));
        assert!(rl.check_and_record("1.1.1.1"));
        assert!(rl.check_and_record("1.1.1.1"));
        assert!(!rl.check_and_record("1.1.1.1"));
        assert!(rl.check_and_record("2.2.2.2"));
        rl.clear("1.1.1.1");
        assert!(rl.check_and_record("1.1.1.1"));
    }

    #[test]
    fn cookie_parsing() {
        assert_eq!(
            cookie_value("other=1; sbh_session=abc123; x=y", SESSION_COOKIE).as_deref(),
            Some("abc123")
        );
        assert_eq!(cookie_value("other=1", SESSION_COOKIE), None);
        let c = session_cookie("tok", 3600, true);
        assert!(c.contains("HttpOnly"));
        assert!(c.contains("SameSite=Lax"));
        assert!(c.contains("Secure"));
    }
}
