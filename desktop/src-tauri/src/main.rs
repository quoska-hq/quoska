#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod auth;
mod indicator;
mod login;
mod start;
mod updates;

use login::reveal;
use reqwest::Client;
use serde::Serialize;
use serde_json::{json, Value};
use std::time::Duration;
use tauri::{
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, State,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;
use tokio::sync::Mutex;

#[derive(Default, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct View {
    origin: Option<String>,
    status: Option<Value>,
    error: Option<String>,
    offline: bool,
    autostart: bool,
    windows_tray: bool,
    auto_clock: Option<bool>,
    auto_started_entry: Option<String>,
    waiting_for_network: bool,
}

#[derive(Default)]
struct Clock {
    session: Option<auth::Session>,
    view: View,
    loaded: bool,
    start: start::Start,
    last_indicator: Option<indicator::State>,
}

struct Desktop {
    client: Client,
    clock: Mutex<Clock>,
    cancel: tokio::sync::Notify,
}

impl Clock {
    fn publish(&mut self, app: &AppHandle) -> View {
        let state = indicator::State::from_view(&self.view);
        if self.last_indicator != Some(state) {
            state.display(app);
            self.last_indicator = Some(state);
        }
        let _ = app.emit("clock", &self.view);
        self.view.clone()
    }

    fn reset(&mut self) {
        self.session = None;
        self.start.cancel();
        self.view = View {
            autostart: self.view.autostart,
            windows_tray: self.view.windows_tray,
            ..View::default()
        };
    }

    async fn request(&mut self, client: &Client, app: &AppHandle, input: Value) -> View {
        let sync = input["action"] == "sync";
        if !sync {
            self.start.cancel();
            self.view.auto_started_entry = None;
        }
        self.send(client, app, input).await;
        if sync && self.start.take_if_idle(&self.view) {
            self.send(client, app, json!({"action":"clock-in","projectId":null}))
                .await;
            if self.view.origin.is_some() {
                if self.view.offline {
                    // Response lost or concurrent clock-in. Never submit twice.
                    let reason = self.view.error.clone();
                    self.send(client, app, json!({"action":"sync"})).await;
                    if self.view.origin.is_some()
                        && self
                            .view
                            .status
                            .as_ref()
                            .is_none_or(|s| s["activeEntry"].is_null())
                    {
                        self.view.error = reason.or_else(|| {
                            Some("Automatisches Einstempeln nicht bestätigt. Bitte prüfe die Stempeluhr.".into())
                        });
                    }
                } else if indicator::State::from_view(&self.view) == indicator::State::Running {
                    self.view.auto_started_entry = self
                        .view
                        .status
                        .as_ref()
                        .and_then(|s| s["activeEntry"]["id"].as_str())
                        .map(str::to_owned);
                }
            }
        }
        self.view.waiting_for_network = self.start.is_waiting();
        self.publish(app)
    }

    async fn send(&mut self, client: &Client, app: &AppHandle, input: Value) {
        let Some(session) = self.session.as_ref() else {
            return;
        };
        let response = client
            .post(format!("{}/api/v1/desktop/clock", session.origin))
            .bearer_auth(&session.token)
            .json(&input)
            .send()
            .await;
        self.view.error = None;
        self.view.offline = true;
        if let Ok(response) = response {
            let code = response.status().as_u16();
            if code == 401 {
                let _ = auth::forget();
                self.reset();
                self.view.error =
                    Some("Deine Freigabe ist abgelaufen. Bitte verbinde Quoska erneut.".into());
                reveal(app);
            } else if let Ok(body) = response.json::<Value>().await {
                if code == 200 && body["data"]["serverNow"].is_string() {
                    let status = &body["data"];
                    let old = self
                        .view
                        .status
                        .as_ref()
                        .and_then(|s| s["question"]["id"].as_str());
                    let new = status["question"]["id"].as_str();
                    if new.is_some() && new != old {
                        reveal(app);
                    }
                    self.view.status = Some(status.clone());
                    self.view.offline = false;
                } else if code == 400 || code == 409 {
                    self.view.error = Some(
                        body["error"]
                            .as_str()
                            .unwrap_or("Stempelung nicht möglich.")
                            .into(),
                    );
                }
            }
        }
    }
}

#[tauri::command]
async fn initialize(app: AppHandle, desktop: State<'_, Desktop>) -> Result<View, &'static str> {
    let mut clock = desktop.clock.lock().await;
    clock.view.autostart = app.autolaunch().is_enabled().unwrap_or(false);
    if !clock.loaded {
        clock.view.windows_tray = cfg!(windows) && app.tray_by_id("clock").is_some();
        clock.session = auth::load().inspect_err(|_| login::fallback(&app))?;
        clock.loaded = true;
        clock.view.origin = clock.session.as_ref().map(|s| s.origin.clone());
        let choice = clock.session.as_ref().and_then(|s| s.auto_clock);
        clock.view.auto_clock = choice;
        clock.start.arm(choice, updates::after_update(&app));
    }
    let view = clock
        .request(&desktop.client, &app, json!({"action":"sync"}))
        .await;
    drop(clock);
    login::present(&app, &view);
    Ok(view)
}

#[tauri::command]
async fn connect(
    app: AppHandle,
    desktop: State<'_, Desktop>,
    server: String,
    autostart: bool,
    auto_clock: bool,
) -> Result<View, &'static str> {
    let mut clock = desktop.clock.lock().await;
    if clock.session.is_some() {
        return Err("Bereits verbunden.");
    }
    use futures_util::future::{select, Either};
    let session = match select(
        Box::pin(auth::authorize(&app, &desktop.client, &server, auto_clock)),
        Box::pin(desktop.cancel.notified()),
    )
    .await
    {
        Either::Left((result, _)) => result?,
        Either::Right(_) => return Err("Verbindung abgebrochen."),
    };
    clock.view.origin = Some(session.origin.clone());
    clock.loaded = true;
    clock.view.auto_clock = session.auto_clock;
    clock.start.arm(session.auto_clock, false);
    clock.session = Some(session);
    reveal(&app);
    let setting = change_autostart(&app, autostart);
    clock.view.autostart = app.autolaunch().is_enabled().unwrap_or(false);
    clock
        .request(&desktop.client, &app, json!({"action":"sync"}))
        .await;
    if let Err(message) = setting {
        clock.view.error = Some(message.into());
    }
    Ok(clock.publish(&app))
}

#[tauri::command]
fn cancel(desktop: State<'_, Desktop>) {
    desktop.cancel.notify_waiters();
}

#[tauri::command]
async fn disconnect(app: AppHandle, desktop: State<'_, Desktop>) -> Result<View, &'static str> {
    let mut clock = desktop.clock.lock().await;
    if let Some(s) = &clock.session {
        auth::revoke(&desktop.client, s).await?;
    }
    auth::forget()?;
    clock.reset();
    Ok(clock.publish(&app))
}

fn change_autostart(app: &AppHandle, enabled: bool) -> Result<(), &'static str> {
    let auto = app.autolaunch();
    // Re-register explicitly enabled logins with the launch argument, including
    // existing connections originally created before the login notice.
    if !enabled && auto.is_enabled().ok() == Some(false) {
        return Ok(());
    }
    let result = if enabled {
        auto.enable()
    } else {
        auto.disable()
    };
    result.map_err(|_| "Autostart konnte nicht geändert werden. Prüfe die Systemeinstellungen.")
}

#[tauri::command]
async fn set_autostart(
    app: AppHandle,
    desktop: State<'_, Desktop>,
    enabled: bool,
) -> Result<View, &'static str> {
    let mut clock = desktop.clock.lock().await;
    change_autostart(&app, enabled)?;
    clock.view.autostart = enabled;
    Ok(clock.publish(&app))
}

#[tauri::command]
async fn set_auto_clock(
    app: AppHandle,
    desktop: State<'_, Desktop>,
    enabled: bool,
) -> Result<View, &'static str> {
    let mut clock = desktop.clock.lock().await;
    let session = clock
        .session
        .as_mut()
        .ok_or("Bitte verbinde Quoska zuerst.")?;
    let previous = session.auto_clock;
    session.auto_clock = Some(enabled);
    if let Err(message) = auth::save(session) {
        session.auto_clock = previous;
        return Err(message);
    }
    if previous.is_none() && clock.view.autostart && app.autolaunch().is_enabled().unwrap_or(false)
    {
        if let Err(message) = change_autostart(&app, true) {
            clock.view.error = Some(message.into());
        }
    }
    clock.view.auto_clock = Some(enabled);
    clock.start.cancel();
    clock.view.waiting_for_network = false;
    Ok(clock.publish(&app))
}

#[tauri::command]
async fn clock_action(
    app: AppHandle,
    desktop: State<'_, Desktop>,
    input: Value,
) -> Result<View, ()> {
    let mut clock = desktop.clock.lock().await;
    Ok(clock.request(&desktop.client, &app, input).await)
}

#[tauri::command]
async fn open_web(app: AppHandle, desktop: State<'_, Desktop>) -> Result<(), &'static str> {
    let clock = desktop.clock.lock().await;
    let origin = clock
        .view
        .origin
        .as_ref()
        .ok_or("Bitte verbinde Quoska zuerst.")?;
    app.opener()
        .open_url(format!("{origin}/app/clock"), None::<String>)
        .map_err(|_| "Browser konnte nicht geöffnet werden.")
}

// Run independently of webview timers, which operating systems may suspend
// for hidden windows. Never retry a mutation after a lost response.
async fn heartbeat(app: AppHandle) {
    loop {
        tokio::time::sleep(Duration::from_secs(60)).await;
        let desktop = app.state::<Desktop>();
        let mut clock = desktop.clock.lock().await;
        clock
            .request(&desktop.client, &app, json!({"action":"sync"}))
            .await;
    }
}

fn main() {
    // Some Wayland compositors reject WebKit's DMA-BUF buffer formats.
    #[cfg(target_os = "linux")]
    if std::env::var_os("WAYLAND_DISPLAY").is_some()
        && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none()
    {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    let autostart = std::env::args_os().skip(1).any(|arg| arg == login::ARG);
    let mut context = tauri::generate_context!();
    if autostart {
        context.config_mut().app.windows[0].visible = false;
    }
    tauri::Builder::default()
        .manage(login::Login::new(autostart))
        .plugin(tauri_plugin_single_instance::init(|app, _, _| reveal(app)))
        .plugin(
            tauri_plugin_autostart::Builder::new()
                .arg(login::ARG)
                .build(),
        )
        .plugin(tauri_plugin_opener::init())
        .manage(Desktop {
            client: Client::builder()
                .redirect(reqwest::redirect::Policy::none())
                .timeout(Duration::from_secs(15))
                .build()
                .expect("HTTP client"),
            clock: Mutex::default(),
            cancel: tokio::sync::Notify::new(),
        })
        .invoke_handler(tauri::generate_handler![
            initialize,
            connect,
            cancel,
            disconnect,
            clock_action,
            set_autostart,
            set_auto_clock,
            login::finish_login,
            open_web,
            updates::update_info,
            updates::check_update,
            updates::install_update
        ])
        .setup(move |app| {
            if autostart {
                login::watch(app.handle());
            }
            updates::setup(app)?;
            let show = MenuItem::with_id(app, "show", "Stempeluhr öffnen", true, None::<&str>)?;
            let quit = MenuItem::with_id(app, "quit", "Quoska beenden", true, None::<&str>)?;
            let state =
                MenuItem::with_id(app, "clock-status", "Nicht verbunden", false, None::<&str>)?;
            let menu = Menu::with_items(app, &[&state, &show, &quit])?;
            app.manage(state);
            let tray = TrayIconBuilder::with_id("clock")
                .icon(indicator::State::Disconnected.icon())
                .tooltip("Quoska – Stempeluhr")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "show" => reveal(app),
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    use tauri::tray::{MouseButton, MouseButtonState, TrayIconEvent};
                    if matches!(
                        event,
                        TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        }
                    ) {
                        reveal(tray.app_handle());
                    }
                })
                .build(app);
            if tray.is_ok() {
                let window = app.get_webview_window("main").unwrap();
                let handle = window.clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        let _ = handle.hide();
                    }
                });
            }
            tauri::async_runtime::spawn(heartbeat(app.handle().clone()));
            Ok(())
        })
        .build(context)
        .expect("Quoska konnte nicht gestartet werden")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                reveal(_app);
            }
        });
}
