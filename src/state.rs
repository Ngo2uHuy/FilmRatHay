use crate::model::{Movie, Provider};
use gloo_storage::{LocalStorage, Storage};
use leptos::prelude::*;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use wasm_bindgen::prelude::*;

const LIBRARY_KEY: &str = "filmrathay.library.v1";
const SETTINGS_KEY: &str = "filmrathay.settings.v1";

#[wasm_bindgen(module = "/public/bridge.js")]
extern "C" {
    #[wasm_bindgen(js_name = applyPreferences)]
    pub fn apply_preferences(sound: bool, music: bool, effects: bool);
    #[wasm_bindgen(js_name = mountPlayer, catch)]
    pub async fn mount_player(
        id: &str,
        url: &str,
        resume: f64,
        callback: &js_sys::Function,
        subtitles: &str,
        on_error: &js_sys::Function,
    ) -> Result<JsValue, JsValue>;
    #[wasm_bindgen(js_name = disposePlayer)]
    pub fn dispose_player();
    #[wasm_bindgen(js_name = preparePlayer)]
    pub fn prepare_player();
    #[wasm_bindgen(js_name = chooseSubtitle)]
    pub fn choose_subtitle();
    #[wasm_bindgen(js_name = setWatching)]
    pub fn set_watching(watching: bool);
    #[wasm_bindgen(js_name = installClientGuard)]
    pub fn install_client_guard();
    #[wasm_bindgen(js_name = observePortrait)]
    pub fn observe_portrait(element: &web_sys::HtmlElement, name: &str);
    #[wasm_bindgen(js_name = disposePortrait)]
    pub fn dispose_portrait(element: &web_sys::HtmlElement);
    #[wasm_bindgen(js_name = clearApiCache, catch)]
    pub async fn clear_api_cache() -> Result<(), JsValue>;
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Progress {
    pub movie: Movie,
    pub episode_name: String,
    pub server: usize,
    pub episode: usize,
    pub position: f64,
    pub duration: f64,
    pub updated_at: f64,
}

impl Progress {
    pub fn percent(&self) -> f64 {
        if self.duration.is_finite() && self.duration > 0.0 {
            (self.position / self.duration * 100.0).clamp(0.0, 100.0)
        } else {
            0.0
        }
    }
    pub fn href(&self) -> String {
        self.movie.watch_href(self.server, self.episode)
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Library {
    pub saved: Vec<Movie>,
    pub history: Vec<Progress>,
}

impl Library {
    pub fn toggle(&mut self, movie: &Movie) -> bool {
        let key = movie.key();
        if self.saved.iter().any(|m| m.key() == key) {
            self.saved.retain(|m| m.key() != key);
            false
        } else {
            self.saved.insert(0, movie.clone());
            self.saved.truncate(100);
            true
        }
    }
    /// Đổi server vẫn xem tiếp được vì cùng tên tập; thứ tự tập có thể khác nhau giữa các server.
    pub fn resume_position(
        &self,
        movie: &Movie,
        server: usize,
        episode: usize,
        episode_name: &str,
    ) -> f64 {
        self.history
            .iter()
            .find(|p| {
                p.movie.key() == movie.key()
                    && p.percent() < 95.0
                    && if p.server == server {
                        p.episode == episode
                    } else {
                        p.episode_name == episode_name
                    }
            })
            .map(|p| p.position)
            .unwrap_or(0.0)
    }
    pub fn update_progress(&mut self, progress: Progress) {
        if !progress.position.is_finite()
            || !progress.duration.is_finite()
            || progress.position < 0.0
            || progress.duration <= 0.0
        {
            return;
        }
        self.history
            .retain(|item| item.movie.key() != progress.movie.key());
        self.history.insert(0, progress);
        self.history.truncate(60);
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(default)]
pub struct Preferences {
    pub sound: bool,
    pub music: bool,
    pub effects: bool,
    pub mascot: bool,
    pub provider: Provider,
    pub auto_next: bool,
}

impl Default for Preferences {
    fn default() -> Self {
        Self {
            sound: false,
            music: false,
            effects: true,
            mascot: true,
            provider: Provider::PhimApi,
            auto_next: true,
        }
    }
}

#[derive(Clone, Copy)]
pub struct AppState {
    pub library: RwSignal<Library>,
    pub saved_keys: Memo<HashSet<String>>,
    pub preferences: RwSignal<Preferences>,
    pub settings_open: RwSignal<bool>,
    pub toast: RwSignal<String>,
    pub storage_error: RwSignal<bool>,
}

impl AppState {
    pub fn load() -> Self {
        let library = RwSignal::new(LocalStorage::get::<Library>(LIBRARY_KEY).unwrap_or_default());
        Self {
            library,
            saved_keys: Memo::new(move |_| {
                library.with(|library| library.saved.iter().map(Movie::key).collect())
            }),
            preferences: RwSignal::new(
                LocalStorage::get::<Preferences>(SETTINGS_KEY).unwrap_or_default(),
            ),
            settings_open: RwSignal::new(false),
            toast: RwSignal::new(String::new()),
            storage_error: RwSignal::new(false),
        }
    }
    pub fn notify(self, message: impl Into<String>) {
        let message = message.into();
        self.toast.set(message.clone());
        gloo_timers::callback::Timeout::new(3500, move || {
            if self.toast.get_untracked() == message {
                self.toast.set(String::new());
            }
        })
        .forget();
    }
    pub fn toggle_saved(self, movie: &Movie) {
        let mut added = false;
        self.library.update(|library| added = library.toggle(movie));
        self.notify(if added {
            "Đã thêm vào danh sách của bạn"
        } else {
            "Đã bỏ khỏi danh sách"
        });
    }
    pub fn persist(self) {
        Effect::new(move |_| {
            if self
                .library
                .with(|library| LocalStorage::set(LIBRARY_KEY, library))
                .is_err()
            {
                self.storage_error.set(true);
            }
        });
        Effect::new(move |_| {
            let settings = self.preferences.get();
            apply_preferences(settings.sound, settings.music, settings.effects);
            if LocalStorage::set(SETTINGS_KEY, settings).is_err() {
                self.storage_error.set(true);
            }
        });
    }
}

pub fn state() -> AppState {
    expect_context::<AppState>()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn existing_preferences_keep_defaults_for_auto_next() {
        let old: Preferences =
            serde_json::from_str(r#"{"provider":"PhimApi","sound":false}"#).unwrap();
        assert!(old.auto_next);
        let disabled: Preferences = serde_json::from_str(r#"{"auto_next":false}"#).unwrap();
        assert!(!disabled.auto_next);
    }
    #[test]
    fn library_separates_providers_and_rejects_invalid_progress() {
        let a = Movie {
            slug: "same".into(),
            ..Default::default()
        };
        let b = Movie {
            provider: Provider::NguonC,
            ..a.clone()
        };
        let mut library = Library::default();
        assert!(library.toggle(&a));
        assert!(library.toggle(&b));
        assert_eq!(library.saved.len(), 2);
        assert!(!library.toggle(&a));
        assert_eq!(library.saved[0].provider, Provider::NguonC);
        library.update_progress(Progress {
            position: f64::NAN,
            duration: 30.0,
            ..Default::default()
        });
        assert!(library.history.is_empty());
        library.update_progress(Progress {
            movie: a,
            position: 30.0,
            duration: 120.0,
            ..Default::default()
        });
        assert_eq!(library.history[0].percent(), 25.0);
    }
    #[test]
    fn resume_follows_episode_name_across_servers() {
        let movie = Movie {
            slug: "phim".into(),
            ..Default::default()
        };
        let mut library = Library::default();
        library.update_progress(Progress {
            movie: movie.clone(),
            episode_name: "2".into(),
            server: 0,
            episode: 1,
            position: 30.0,
            duration: 120.0,
            ..Default::default()
        });
        assert_eq!(library.resume_position(&movie, 0, 1, "2"), 30.0);
        assert_eq!(library.resume_position(&movie, 1, 0, "2"), 30.0);
        assert_eq!(library.resume_position(&movie, 1, 1, "3"), 0.0);
        assert_eq!(library.resume_position(&movie, 0, 0, "2"), 0.0);
    }
}
