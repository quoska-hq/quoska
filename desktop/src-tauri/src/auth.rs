use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use rand::{rngs::OsRng, RngCore};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::time::Duration;
use tauri_plugin_opener::OpenerExt;
use tokio::{
    io::{AsyncReadExt, AsyncWriteExt},
    net::TcpListener,
    time::timeout,
};
use url::Url;

const STORAGE: &str = "Der Passwortspeicher ist gesperrt oder nicht verfügbar.";
const UNAVAILABLE: &str =
    "Quoska ist nicht erreichbar. Prüfe die Serveradresse und deine Verbindung.";

#[derive(Serialize, Deserialize)]
pub struct Session {
    pub origin: String,
    pub token: String,
    // Connections made before the preference existed wait for a choice.
    #[serde(default)]
    pub auto_clock: Option<bool>,
}

fn entry() -> Result<keyring::Entry, &'static str> {
    keyring::Entry::new("de.quoska.desktop", "session").map_err(|_| STORAGE)
}

pub fn load() -> Result<Option<Session>, &'static str> {
    match entry()?.get_password() {
        Ok(value) => serde_json::from_str(&value).map(Some).map_err(|_| STORAGE),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err(STORAGE),
    }
}

pub fn save(session: &Session) -> Result<(), &'static str> {
    let encoded = serde_json::to_string(session).map_err(|_| STORAGE)?;
    entry()?.set_password(&encoded).map_err(|_| STORAGE)
}

pub fn forget() -> Result<(), &'static str> {
    match entry()?.delete_credential() {
        Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
        _ => Err(STORAGE),
    }
}

pub async fn revoke(client: &Client, session: &Session) -> Result<(), &'static str> {
    let result = client
        .delete(format!("{}/api/v1/browser-extension/token", session.origin))
        .bearer_auth(&session.token)
        .send()
        .await
        .map_err(|_| UNAVAILABLE)?;
    match result.status().as_u16() {
        204 | 401 => Ok(()),
        _ => Err("Gerät konnte nicht getrennt werden."),
    }
}

fn origin(input: &str) -> Result<String, &'static str> {
    let message = "Gib eine HTTPS-Adresse ohne Pfad an. Lokal ist auch HTTP erlaubt.";
    let url = Url::parse(input.trim()).map_err(|_| message)?;
    let local = matches!(url.host_str(), Some("127.0.0.1" | "localhost" | "[::1]"));
    if !(url.scheme() == "https" || url.scheme() == "http" && local)
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != "/"
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(message);
    }
    Ok(url.origin().ascii_serialization())
}

fn secret() -> String {
    let mut bytes = [0; 32];
    OsRng.fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

fn callback(request: &str, state: &str) -> Option<Result<String, &'static str>> {
    let path = request
        .lines()
        .next()?
        .strip_prefix("GET ")?
        .split_whitespace()
        .next()?;
    if !path.starts_with("/connected?") {
        return None;
    }
    let url = Url::parse(&format!("http://127.0.0.1{path}")).ok()?;
    let param = |name| {
        url.query_pairs()
            .find(|(k, _)| k == name)
            .map(|(_, v)| v.into_owned())
    };
    if param("state")? != state {
        return None;
    }
    Some(
        param("code")
            .filter(|c| c.len() == 43)
            .ok_or("Verbindung abgebrochen."),
    )
}

async fn receive(listener: TcpListener, state: &str) -> Result<String, &'static str> {
    loop {
        let (mut stream, _) = listener.accept().await.map_err(|_| UNAVAILABLE)?;
        let mut bytes = [0u8; 8192];
        let mut len = 0;
        while len < bytes.len() && !bytes[..len].contains(&b'\n') {
            match timeout(Duration::from_secs(2), stream.read(&mut bytes[len..])).await {
                Ok(Ok(n)) if n > 0 => len += n,
                _ => break,
            }
        }
        let Some(code) = callback(&String::from_utf8_lossy(&bytes[..len]), state) else {
            continue;
        };
        let _ = stream.write_all(b"HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n<title>Quoska</title><p>Du kannst dieses Fenster jetzt schlie&szlig;en und zu Quoska Desktop wechseln.</p>").await;
        return code;
    }
}

pub async fn authorize(
    app: &tauri::AppHandle,
    client: &Client,
    server: &str,
    auto_clock: bool,
) -> Result<Session, &'static str> {
    let origin = origin(server)?;
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|_| UNAVAILABLE)?;
    let redirect = format!(
        "http://{}/connected",
        listener.local_addr().map_err(|_| UNAVAILABLE)?
    );
    let verifier = secret();
    let state = secret();
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let url = Url::parse_with_params(
        &format!("{origin}/app/desktop/connect"),
        &[
            ("redirect_uri", &redirect),
            ("state", &state),
            ("code_challenge", &challenge),
        ],
    )
    .map_err(|_| UNAVAILABLE)?;
    app.opener()
        .open_url(url.as_str(), None::<String>)
        .map_err(|_| "Browser konnte nicht geöffnet werden.")?;
    let code = timeout(Duration::from_secs(180), receive(listener, &state))
        .await
        .map_err(|_| "Zeit abgelaufen. Bitte starte die Verbindung erneut.")??;
    let response: Value = client
        .post(format!(
            "{origin}/api/v1/browser-extension/token?client=desktop"
        ))
        .json(&json!({"code":code, "codeVerifier":verifier, "redirectUri":redirect}))
        .send()
        .await
        .map_err(|_| UNAVAILABLE)?
        .json()
        .await
        .map_err(|_| UNAVAILABLE)?;
    let token = response["data"]["accessToken"]
        .as_str()
        .filter(|v| v.starts_with("qbe_"))
        .ok_or("Freigabe fehlgeschlagen. Bitte verbinde Quoska erneut.")?
        .to_owned();
    let session = Session {
        origin,
        token,
        auto_clock: Some(auto_clock),
    };
    if save(&session).is_err() {
        let _ = revoke(client, &session).await;
        return Err(STORAGE);
    }
    Ok(session)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn preexisting_connections_need_an_explicit_choice() {
        let session: Session =
            serde_json::from_str(r#"{"origin":"https://example.test","token":"test"}"#).unwrap();
        assert_eq!(session.auto_clock, None);
        for choice in [true, false] {
            let session = Session {
                origin: String::new(),
                token: String::new(),
                auto_clock: Some(choice),
            };
            assert_eq!(
                serde_json::from_str::<Session>(&serde_json::to_string(&session).unwrap())
                    .unwrap()
                    .auto_clock,
                Some(choice)
            );
        }
    }

    #[test]
    fn only_secure_or_local_servers() {
        assert_eq!(
            origin("https://app.example.org/").unwrap(),
            "https://app.example.org"
        );
        assert!(origin("http://127.0.0.1:3000").is_ok());
        for url in [
            "http://example.org",
            "https://user@example.org",
            "file:///test",
            "https://example.org/a",
        ] {
            assert!(origin(url).is_err());
        }
    }

    #[test]
    fn callback_requires_exact_path_and_state() {
        let code = secret();
        let raw = format!("GET /connected?state=abc&code={code} HTTP/1.1\r\n");
        assert!(callback(&raw, "wrong").is_none());
        assert!(callback(&raw.replace("connected", "something"), "abc").is_none());
        assert_eq!(callback(&raw, "abc"), Some(Ok(code)));
        assert!(callback(
            "GET /connected?state=abc&error=access_denied HTTP/1.1",
            "abc"
        )
        .unwrap()
        .is_err());
    }
}
