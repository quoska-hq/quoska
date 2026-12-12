use super::{indicator, View};
use serde_json::{json, Value};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::{
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
};

pub const ARG: &str = "--autostart";

// A tray click, slow startup or a question can open the clock before the
// initial sync finishes. Only the first presentation may change its position.
pub struct Login(AtomicBool);

impl Login {
    pub fn new(autostart: bool) -> Self {
        Self(AtomicBool::new(autostart))
    }

    fn take(&self) -> bool {
        self.0.swap(false, Ordering::Relaxed)
    }
}

fn inset(origin: i32, available: u32, size: u32, gap: u32) -> i32 {
    origin.saturating_add_unsigned(available.saturating_sub(size).saturating_sub(gap))
}

fn place(window: &WebviewWindow) -> tauri::Result<()> {
    let Some(monitor) = window.current_monitor()?.or(window.primary_monitor()?) else {
        return Ok(());
    };
    let area = monitor.work_area();
    // GTK only learns the frame bounds when a hidden window is mapped.
    #[cfg(target_os = "linux")]
    let size = window.inner_size()?;
    #[cfg(not(target_os = "linux"))]
    let size = window.outer_size()?;
    let gap = (16.0 * monitor.scale_factor()).round() as u32;
    window.set_position(PhysicalPosition::new(
        inset(area.position.x, area.size.width, size.width, gap),
        inset(area.position.y, area.size.height, size.height, gap),
    ))
}

fn show_clock(app: &AppHandle, corner: bool) {
    if let Some(window) = app.get_webview_window("main") {
        if corner {
            let _ = place(&window);
        }
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

pub fn reveal(app: &AppHandle) {
    if let Some(notice) = app.get_webview_window("login") {
        let _ = notice.destroy();
    }
    show_clock(app, app.state::<Login>().take());
}

pub fn fallback(app: &AppHandle) {
    if app.state::<Login>().take() {
        show_clock(app, true);
    }
}

pub fn watch(app: &AppHandle) {
    // Surface the full clock if credentials, the network or the webview stall.
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_secs(6)).await;
        fallback(&app);
    });
}

fn confirmation(view: &View) -> Option<Value> {
    if view.error.is_some()
        || view.auto_clock.is_none()
        || indicator::State::from_view(view) != indicator::State::Running
    {
        return None;
    }
    let entry = &view.status.as_ref()?["activeEntry"];
    let id = entry["id"].as_str()?;
    let since = entry["clockIn"].as_str()?;
    Some(json!({
        "automatic": view.auto_started_entry.as_deref() == Some(id),
        "since": since
    }))
}

pub fn present(app: &AppHandle, view: &View) {
    if !app.state::<Login>().take() {
        return;
    }
    if let Some(data) = confirmation(view).filter(|_| app.tray_by_id("clock").is_some()) {
        // Keep the existing clock and its single heartbeat in the main window.
        let (width, height) = (368.0, 120.0);
        let notice = WebviewWindowBuilder::new(app, "login", WebviewUrl::default())
            .title("Quoska · Arbeitszeit läuft")
            .initialization_script(format!("window.__QUOSKA_LOGIN__ = {data};"))
            .inner_size(width, height)
            // GTK forces a taller default if resizing is disabled. Equal
            // constraints keep the notice fixed at its requested height.
            .resizable(cfg!(target_os = "linux"))
            .min_inner_size(width, height)
            .max_inner_size(width, height)
            .visible(false)
            .focused(false)
            .decorations(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .build();
        if let Ok(window) = notice {
            let _ = place(&window);
            if app
                .get_webview_window("main")
                .is_some_and(|w| w.is_visible().unwrap_or(false))
            {
                let _ = window.destroy();
                return;
            }
            if window.show().is_ok() {
                return;
            }
            let _ = window.destroy();
        }
    }
    show_clock(app, true);
}

#[tauri::command]
pub fn finish_login(window: WebviewWindow, open: bool) {
    if window.label() == "login" {
        if open {
            show_clock(window.app_handle(), false);
        }
        let _ = window.destroy();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_login_can_present_once() {
        assert!(!Login::new(false).take());
        let login = Login::new(true);
        assert!(login.take());
        assert!(!login.take());
    }

    #[test]
    fn corner_accounts_for_taskbar_scaling_and_negative_monitor_origins() {
        assert_eq!(inset(0, 1032, 120, 16), 896);
        assert_eq!(inset(-1920, 1920, 552, 24), -576);
        assert_eq!(inset(45, 600, 610, 16), 45);
    }

    #[test]
    fn only_confirmed_matching_entries_claim_automatic_clock_in() {
        let mut view = View {
            origin: Some("https://example.test".into()),
            auto_clock: Some(true),
            status: Some(
                json!({"activeEntry": {"id":"a", "status":"running", "clockIn":"now"}, "question":null}),
            ),
            ..View::default()
        };
        assert_eq!(confirmation(&view).unwrap()["automatic"], false);
        view.auto_started_entry = Some("a".into());
        assert_eq!(confirmation(&view).unwrap()["automatic"], true);
        view.offline = true;
        assert!(confirmation(&view).is_none());
        view.offline = false;
        view.status.as_mut().unwrap()["question"] = json!({"id":"review"});
        assert!(confirmation(&view).is_none());
        view.status.as_mut().unwrap()["question"] = Value::Null;
        view.status.as_mut().unwrap()["activeEntry"]["status"] = json!("paused");
        assert!(confirmation(&view).is_none());
    }
}
