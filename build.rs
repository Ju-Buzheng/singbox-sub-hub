//! Ensure web/dist exists so rust-embed compiles even before the frontend is built.
use std::path::Path;

fn main() {
    let dist = Path::new("web/dist");
    if !dist.exists() {
        std::fs::create_dir_all(dist).expect("create web/dist");
    }
    let index = dist.join("index.html");
    if !index.exists() {
        std::fs::write(
            &index,
            "<!doctype html><meta charset=\"utf-8\"><title>singbox-sub-hub</title><body style=\"font-family:sans-serif\"><h1>singbox-sub-hub</h1><p>Frontend not built. Run <code>cd web &amp;&amp; pnpm install &amp;&amp; pnpm build</code>, then rebuild the binary.</p></body>",
        )
        .expect("write placeholder index.html");
    }
    println!("cargo:rerun-if-changed=web/dist");
    println!("cargo:rerun-if-changed=migrations");
}
