use super::Desktop;
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_updater::{Update, UpdaterExt};
use tokio::sync::Mutex;

#[derive(Default)]
pub struct Pending(Mutex<Option<Update>>);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Info {
    version: String,
    enabled: bool,
}

#[tauri::command]
pub fn update_info(app: AppHandle) -> Info {
    Info {
        version: app.package_info().version.to_string(),
        enabled: app.try_state::<Pending>().is_some(),
    }
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    // Distribution packages are updated through their package manager.
    if app.config().plugins.0.contains_key("updater")
        && (!cfg!(target_os = "linux") || std::env::var_os("APPIMAGE").is_some())
    {
        app.handle()
            .plugin(tauri_plugin_updater::Builder::new().build())?;
        app.manage(Pending::default());
    }
    Ok(())
}

fn package(app: &AppHandle) -> Result<std::path::PathBuf, &'static str> {
    let dir = app
        .path()
        .app_cache_dir()
        .map_err(|_| "Kein Cache verfügbar.")?;
    std::fs::create_dir_all(&dir).map_err(|_| "Kein Cache verfügbar.")?;
    Ok(dir.join("update.bin"))
}

#[tauri::command]
pub async fn check_update(app: AppHandle, download: bool) -> Result<Value, &'static str> {
    let state = app
        .try_state::<Pending>()
        .ok_or("Updates sind hier deaktiviert.")?;
    let mut pending = state.0.try_lock().map_err(|_| "Prüfung läuft bereits.")?;
    let updater = app
        .updater_builder()
        .timeout(Duration::from_secs(180))
        .build()
        .map_err(|_| "Update-Konfiguration ungültig.")?;
    let result = updater
        .check()
        .await
        .map_err(|_| "Updates derzeit nicht erreichbar.")?;
    let path = package(&app)?;
    let Some(update) = result else {
        *pending = None;
        let _ = std::fs::remove_file(path);
        return Ok(Value::Null);
    };
    let version = update.version.clone();
    // Never trust a cached file, including after an interrupted download.
    let mut ready = std::fs::read(&path).is_ok_and(|bytes| update.verify(&bytes).is_ok());
    if !ready && download {
        let _ = app.emit("update-download", &version);
        let bytes = update
            .download(|_, _| {}, || {})
            .await
            .map_err(|_| "Download oder Signaturprüfung fehlgeschlagen.")?;
        std::fs::write(path, bytes).map_err(|_| "Update konnte nicht gespeichert werden.")?;
        ready = true;
    }
    *pending = ready.then_some(update);
    Ok(json!({ "version": version, "ready": ready }))
}

pub fn after_update(app: &AppHandle) -> bool {
    let Ok(path) = package(app) else {
        return false;
    };
    let path = path.with_file_name("relaunch");
    let Ok(target) = std::fs::read_to_string(&path) else {
        return false;
    };
    let recent = path
        .metadata()
        .and_then(|m| m.modified())
        .ok()
        .and_then(|t| t.elapsed().ok())
        .is_some_and(|age| age < Duration::from_secs(600));
    let _ = std::fs::remove_file(path);
    recent && target == app.package_info().version.to_string()
}

fn safe_to_restart(status: Option<&Value>, offline: bool) -> bool {
    !offline
        && status.is_some_and(|s| {
            s.get("activeEntry") == Some(&Value::Null) && s.get("question") == Some(&Value::Null)
        })
}

#[tauri::command]
pub async fn install_update(
    app: AppHandle,
    desktop: State<'_, Desktop>,
    version: String,
) -> Result<(), &'static str> {
    let state = app
        .try_state::<Pending>()
        .ok_or("Updates sind hier deaktiviert.")?;
    let pending = state.0.lock().await;
    let update = pending
        .as_ref()
        .filter(|u| u.version == version)
        .ok_or("Bitte erneut prüfen.")?;
    let bytes = std::fs::read(package(&app)?).map_err(|_| "Bitte erneut herunterladen.")?;
    // Serialize the final server check and restart with all clock mutations.
    let mut clock = desktop.clock.lock().await;
    if clock.session.is_some() {
        let view = clock
            .request(&desktop.client, &app, json!({"action":"sync"}))
            .await;
        if !safe_to_restart(view.status.as_ref(), view.offline) {
            return Err("Bitte zuerst online gehen und ausstempeln.");
        }
    }
    // An installer relaunch is not a new working day. Windows can exit
    // directly inside install(), so write the marker before handing off.
    let marker = package(&app)?.with_file_name("relaunch");
    std::fs::write(&marker, version)
        .map_err(|_| "Update-Neustart konnte nicht vorbereitet werden.")?;
    if update.install(bytes).is_err() {
        let _ = std::fs::remove_file(marker);
        return Err("Installation fehlgeschlagen. Bitte erneut prüfen.");
    }
    app.restart()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn only_a_confirmed_idle_clock_can_restart() {
        let idle = json!({"activeEntry":null,"question":null});
        assert!(safe_to_restart(Some(&idle), false));
        assert!(!safe_to_restart(Some(&idle), true));
        assert!(!safe_to_restart(None, false));
        for blocked in [
            json!({}),
            json!({"activeEntry":null,"question":{}}),
            json!({"activeEntry":{"status":"paused"},"question":null}),
            json!({"activeEntry":{"status":"running"},"question":null}),
        ] {
            assert!(!safe_to_restart(Some(&blocked), false));
        }
    }
}
