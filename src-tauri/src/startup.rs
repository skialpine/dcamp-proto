use std::time::Duration;
use tauri::{plugin::TauriPlugin, Runtime, Webview};

const DCAMP_HOME: &str = "https://decentespresso.com/dcamp/";

#[tauri::command]
async fn reachable<R: Runtime>(webview: Webview<R>) -> Option<&'static str> {
    if webview.label() != "main" || !webview.url().is_ok_and(|url| crate::is_startup_page(&url)) {
        return None;
    }

    response_ok(DCAMP_HOME).await.then_some(DCAMP_HOME)
}

async fn response_ok(url: &str) -> bool {
    let provider = std::sync::Arc::new(rustls::crypto::ring::default_provider());
    let Ok(builder) = rustls::ClientConfig::builder_with_provider(provider.clone())
        .with_safe_default_protocol_versions()
    else {
        return false;
    };
    #[cfg(not(target_os = "android"))]
    let tls = match rustls_platform_verifier::Verifier::new(provider) {
        Ok(verifier) => builder
            .dangerous()
            .with_custom_certificate_verifier(std::sync::Arc::new(verifier))
            .with_no_client_auth(),
        Err(_) => return false,
    };
    #[cfg(target_os = "android")]
    let tls = builder
        .with_root_certificates(rustls::RootCertStore {
            roots: webpki_roots::TLS_SERVER_ROOTS.to_vec(),
        })
        .with_no_client_auth();
    let Ok(client) = reqwest::Client::builder()
        .tls_backend_preconfigured(tls)
        .redirect(reqwest::redirect::Policy::none())
        .timeout(Duration::from_secs(8))
        .build()
    else {
        return false;
    };

    client
        .get(url)
        .header(reqwest::header::CACHE_CONTROL, "no-cache")
        .send()
        .await
        .is_ok_and(|response| response.status().is_success())
}

pub fn plugin<R: Runtime>() -> TauriPlugin<R> {
    tauri::plugin::Builder::new("dcamp-startup")
        .invoke_handler(tauri::generate_handler![reachable])
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{
        io::{Read, Write},
        net::TcpListener,
    };

    #[test]
    fn startup_probe_requires_a_success_status() {
        for (status, expected) in [
            ("200 OK", true),
            ("503 Service Unavailable", false),
            ("302 Found", false),
        ] {
            let listener = TcpListener::bind("127.0.0.1:0").unwrap();
            let address = listener.local_addr().unwrap();
            let server = std::thread::spawn(move || {
                let (mut stream, _) = listener.accept().unwrap();
                stream
                    .set_read_timeout(Some(Duration::from_secs(2)))
                    .unwrap();
                let mut request = [0; 512];
                let read = stream.read(&mut request).unwrap();
                assert!(request[..read].starts_with(b"GET /dcamp/ "));
                write!(
                    stream,
                    "HTTP/1.1 {status}\r\nLocation: /other\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
                )
                .unwrap();
            });
            assert_eq!(
                tauri::async_runtime::block_on(response_ok(&format!("http://{address}/dcamp/"))),
                expected,
                "{status}"
            );
            server.join().unwrap();
        }
    }
}
