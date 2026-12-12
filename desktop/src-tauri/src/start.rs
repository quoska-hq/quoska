use super::View;
use serde_json::Value;
use std::time::{Duration, Instant};

// A process gets one opportunity to start the clock. Focus, tray clicks,
// another launch of the same instance and webview reloads never arm this.
#[derive(Default)]
pub struct Start {
    pending: Option<Instant>,
}

impl Start {
    pub fn arm(&mut self, enabled: Option<bool>, after_update: bool) {
        self.pending = (enabled == Some(true) && !after_update).then(Instant::now);
    }

    pub fn is_waiting(&self) -> bool {
        self.pending.is_some()
    }

    pub fn cancel(&mut self) {
        self.pending = None;
    }

    pub fn take_if_idle(&mut self, view: &View) -> bool {
        let Some(started) = self.pending.take() else {
            return false;
        };
        if started.elapsed() > Duration::from_secs(120)
            || view.origin.is_none()
            || view.auto_clock != Some(true)
            || view.error.is_some()
        {
            return false;
        }
        // On login Wi-Fi may still be coming up. Only retry a read, never
        // a clock-in which may already have succeeded on the server.
        if view.offline {
            self.pending = Some(started);
            return false;
        }
        view.status.as_ref().is_some_and(|s| {
            s.get("activeEntry") == Some(&Value::Null)
                && s.get("question") == Some(&Value::Null)
                && s["serverNow"].is_string()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    fn idle() -> View {
        View {
            origin: Some("https://example.test".into()),
            auto_clock: Some(true),
            status: Some(json!({"serverNow":"now","activeEntry":null,"question":null})),
            ..View::default()
        }
    }

    #[test]
    fn only_a_real_enabled_launch_can_start_once() {
        let mut start = Start::default();
        for (enabled, update) in [(None, false), (Some(false), false), (Some(true), true)] {
            start.arm(enabled, update);
            assert!(!start.take_if_idle(&idle()));
        }
        start.arm(Some(true), false);
        assert!(start.take_if_idle(&idle()));
        assert!(!start.take_if_idle(&idle()));
    }

    #[test]
    fn no_late_start_after_a_pause_running_entry_review_or_broken_response() {
        for status in [
            json!({"activeEntry":{"status":"running"},"question":null,"serverNow":"now"}),
            json!({"activeEntry":{"status":"paused"},"question":null,"serverNow":"now"}),
            json!({"activeEntry":null,"question":{"id":"pending"},"serverNow":"now"}),
            json!({"serverNow":"now"}),
            json!(null),
        ] {
            let mut start = Start::default();
            start.arm(Some(true), false);
            assert!(!start.take_if_idle(&View {
                status: Some(status),
                ..idle()
            }));
            assert!(!start.take_if_idle(&idle()));
        }
    }

    #[test]
    fn read_may_wait_for_network_but_manual_actions_and_timeout_cancel_it() {
        let mut start = Start::default();
        start.arm(Some(true), false);
        assert!(!start.take_if_idle(&View {
            offline: true,
            ..idle()
        }));
        assert!(start.take_if_idle(&idle()));
        start.arm(Some(true), false);
        start.cancel();
        assert!(!start.take_if_idle(&idle()));
        start.pending = Some(Instant::now() - Duration::from_secs(121));
        assert!(!start.take_if_idle(&idle()));
    }
}
