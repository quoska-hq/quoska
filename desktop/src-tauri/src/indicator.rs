use super::View;
use tauri::{image::Image, menu::MenuItem, AppHandle, Manager, Wry};

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum State {
    Disconnected,
    Idle,
    Running,
    Paused,
    Review,
    Offline,
}

impl State {
    pub fn from_view(view: &View) -> Self {
        if view.origin.is_none() {
            return Self::Disconnected;
        }
        let Some(status) = view.status.as_ref().filter(|_| !view.offline) else {
            return Self::Offline;
        };
        if !status["question"].is_null() {
            return Self::Review;
        }
        match status["activeEntry"]["status"].as_str() {
            Some("running") => Self::Running,
            Some("paused") => Self::Paused,
            _ if status["activeEntry"].is_null() => Self::Idle,
            _ => Self::Offline,
        }
    }

    fn label(self) -> &'static str {
        match self {
            Self::Disconnected => "Nicht verbunden",
            Self::Idle => "Ausgestempelt",
            Self::Running => "Arbeitszeit läuft",
            Self::Paused => "Pause läuft",
            Self::Review => "Arbeitsende prüfen",
            Self::Offline => "Offline · Zeitstatus unbekannt",
        }
    }

    fn color(self) -> Option<[u8; 3]> {
        // Match the extension's status colors. The glyphs distinguish the
        // states on small icons and for people who cannot tell colors apart.
        match self {
            Self::Running => Some([5, 150, 105]),
            Self::Paused => Some([217, 119, 6]),
            Self::Review => Some([97, 81, 200]),
            Self::Offline => Some([220, 38, 38]),
            _ => None,
        }
    }

    fn glyph(self, x: f32, y: f32) -> bool {
        match self {
            Self::Running => (-0.3..=0.46).contains(&x) && y.abs() <= (0.46 - x) * 0.6,
            Self::Paused => (0.09..=0.36).contains(&x.abs()) && y.abs() < 0.42,
            Self::Review => {
                x.abs() <= 0.13 && ((-0.50..=0.12).contains(&y) || (0.26..0.51).contains(&y))
            }
            Self::Offline => (x.abs() - y.abs()).abs() < 0.20 && x.abs().max(y.abs()) <= 0.39,
            _ => false,
        }
    }

    pub fn icon(self) -> Image<'static> {
        // Crop the padded app artwork so the bear stays recognizable at 16 px.
        // Leave a white surround for dark taskbars and room for the badge.
        const BASE: Image<'_> = tauri::include_image!("./icons/64x64.png");
        const SIZE: usize = 40;
        let badge = self.color();
        let offset = if badge.is_some() { 14 } else { 12 };
        let mut pixels = Vec::with_capacity(SIZE * SIZE * 4);
        for row in 0..SIZE {
            for col in 0..SIZE {
                let x = (col as f32 - 26.5) / 13.0;
                let y = (row as f32 - 26.5) / 13.0;
                let d = x * x + y * y;
                if let Some([r, g, b]) = badge.filter(|_| d <= 1.0) {
                    let color = if d > 0.74 || self.glyph(x, y) {
                        [255; 4]
                    } else {
                        [r, g, b, 255]
                    };
                    pixels.extend_from_slice(&color);
                    continue;
                }
                let dx = 9usize.saturating_sub(col.min(SIZE - 1 - col));
                let dy = 9usize.saturating_sub(row.min(SIZE - 1 - row));
                if dx * dx + dy * dy > 9 * 9 {
                    pixels.extend_from_slice(&[0; 4]);
                } else {
                    let i = ((row + offset) * BASE.width() as usize + col + offset) * 4;
                    pixels.extend_from_slice(&BASE.rgba()[i..i + 4]);
                }
            }
        }
        Image::new_owned(pixels, SIZE as u32, SIZE as u32)
    }

    pub fn display(self, app: &AppHandle) {
        let title = format!("Quoska · {}", self.label());
        if let Some(item) = app.try_state::<MenuItem<Wry>>() {
            let _ = item.set_text(self.label());
        }
        if let Some(tray) = app.tray_by_id("clock") {
            let _ = tray.set_tooltip(Some(&title));
            let _ = tray.set_icon(Some(self.icon()));
        }
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.set_title(if self == Self::Disconnected {
                "Quoska"
            } else {
                &title
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn offline_and_review_take_precedence_over_a_cached_running_clock() {
        let mut view = View::default();
        assert_eq!(State::from_view(&view), State::Disconnected);
        view.origin = Some("https://example.test".into());
        view.status = Some(json!({"activeEntry":null,"question":null}));
        assert_eq!(State::from_view(&view), State::Idle);
        for (status, state) in [("paused", State::Paused), ("running", State::Running)] {
            view.status = Some(json!({"activeEntry":{"status":status},"question":null}));
            assert_eq!(State::from_view(&view), state);
        }
        view.status.as_mut().unwrap()["question"] = json!({"id":"review"});
        assert_eq!(State::from_view(&view), State::Review);
        view.offline = true;
        assert_eq!(State::from_view(&view), State::Offline);
    }

    #[test]
    fn tray_retains_logo_and_idle_clears_the_badge() {
        let base = State::Disconnected.icon();
        for state in [State::Running, State::Paused, State::Review, State::Offline] {
            let img = state.icon();
            assert_eq!(img.rgba()[3], 0);
            assert!(
                img.rgba()
                    .as_chunks::<4>()
                    .0
                    .iter()
                    .filter(|p| p[0] < 40 && p[1] < 40 && p[3] == 255)
                    .count()
                    > 200
            );
            let rgb = state.color().unwrap();
            assert!(img
                .rgba()
                .as_chunks::<4>()
                .0
                .iter()
                .any(|p| p[0..3] == rgb && p[3] == 255));
        }
        assert_eq!(State::Idle.icon().rgba(), base.rgba());
    }
}
