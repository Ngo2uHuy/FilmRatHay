use crate::{
    model::{Movie, Provider},
    state::{clear_api_cache, state},
};
use leptos::prelude::*;
use leptos_router::{
    components::A,
    hooks::{use_location, use_navigate, use_query_map},
};
use wasm_bindgen::JsCast;

#[component]
pub fn Icon(name: &'static str, #[prop(default = "")] class: &'static str) -> impl IntoView {
    let path = match name {
        "play" => "m9 5 11 7-11 7V5Z",
        "search" => "m21 21-4.6-4.6M19 10.5a8.5 8.5 0 1 1-17 0 8.5 8.5 0 0 1 17 0Z",
        "plus" => "M12 5v14M5 12h14",
        "check" => "m5 12 4 4L19 6",
        "arrow" => "M4 12h16m-6-6 6 6-6 6",
        "back" => "M20 12H4m6 6-6-6 6-6",
        "close" => "m6 6 12 12M6 18 18 6",
        "settings" => {
            "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm-2-5h4l1 3 3 1 3 2v4l-3 1-1 3-2 4h-4l-1-3-3-1-4-2v-4l3-1 1-3 3-4Z"
        }
        "bookmark" => "M6 3h12v18l-6-4-6 4V3Z",
        "clock" => "M12 8v5l3 2M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
        "volume" => "M11 5 6 9H3v6h3l5 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14",
        "sparkle" => "m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z",
        "globe" => {
            "M2 12h20M12 2c5 5 5 15 0 20-5-5-5-15 0-20Zm10 10a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z"
        }
        "chevron" => "m9 5 7 7-7 7",
        "film" => "M3 3h18v18H3V3Zm5 0v18M16 3v18M3 8h5M3 16h5m8-8h5m-5 8h5",
        "info" => "M12 11v6m0-10v1m10 4a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z",
        _ => "M5 12h14",
    };
    view! { <svg class=class width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=path/></svg> }
}

#[component]
pub fn AdSlot(placement: &'static str) -> impl IntoView {
    view! { <aside class="ad-slot" data-ad-placement=placement aria-label="Quảng cáo"><span>"Quảng cáo"</span><div class="ad-content"/></aside> }
}

#[component]
pub fn Brand() -> impl IntoView {
    view! { <A href="/" attr:class="brand" attr:aria-label="FilmRatHay — Trang chủ">"film"<span>"rất"</span>"hay"<i>"."</i></A> }
}

/// Trang xem trùng nội dung với trang phim, và `page=1` trùng với trang không có tham số.
fn canonical_path(path: &str, search: &str) -> String {
    if let Some(movie) = path.strip_prefix("/watch/") {
        return format!("/movie/{movie}");
    }
    let query = search
        .trim_start_matches('?')
        .split('&')
        .filter(|pair| !pair.is_empty() && *pair != "page=1")
        .collect::<Vec<_>>()
        .join("&");
    if query.is_empty() {
        path.to_string()
    } else {
        format!("{path}?{query}")
    }
}

fn set_page_url(path: &str) {
    let Some(window) = web_sys::window() else {
        return;
    };
    let (Some(document), Ok(origin)) = (window.document(), window.location().origin()) else {
        return;
    };
    let url = format!("{origin}{path}");
    crate::pages::set_head_meta(&document, "property", "og:url", &url);
    let link = document
        .query_selector("link[rel=\"canonical\"]")
        .ok()
        .flatten()
        .or_else(|| {
            let link = document.create_element("link").ok()?;
            link.set_attribute("rel", "canonical").ok()?;
            document.head()?.append_child(&link).ok()?;
            Some(link)
        });
    if let Some(link) = link {
        let _ = link.set_attribute("href", &url);
    }
}

#[component]
pub fn Header() -> impl IntoView {
    let app = state();
    let location = use_location();
    let search = RwSignal::new(String::new());
    let query = use_query_map();
    let active = Memo::new(move |_| {
        let path = location.pathname.get();
        if path.starts_with("/football") {
            "football"
        } else if path == "/library" {
            "library"
        } else if path == "/explore" {
            match query.read().get("type").as_deref() {
                Some("single") => "single",
                Some("series") => "series",
                Some("anime") => "anime",
                Some("4k") => "4k",
                _ => "home",
            }
        } else if path == "/" {
            "home"
        } else {
            ""
        }
    });
    Effect::new(move |_| {
        if location.pathname.get() == "/search" {
            search.set(query.read().get("q").unwrap_or_default());
        }
    });
    Effect::new(move |_| {
        set_page_url(&canonical_path(
            &location.pathname.get(),
            &location.search.get(),
        ));
    });
    let navigate = use_navigate();
    view! {
        <a class="skip-link" href="#main">"Đến nội dung chính"</a>
        <header class="site-header">
            <div class="header-inner">
                <Brand/>
                <nav class="main-nav" aria-label="Điều hướng chính">
                    <A href="/" attr:class=move || if active.get() == "home" { "nav-link active" } else { "nav-link" }>"Khám phá"</A>
                    <A href="/explore?type=single" attr:class=move || if active.get() == "single" { "nav-link active" } else { "nav-link" }>"Phim lẻ"</A>
                    <A href="/explore?type=series" attr:class=move || if active.get() == "series" { "nav-link active" } else { "nav-link" }>"Phim bộ"</A>
                    <A href="/explore?type=anime" attr:class=move || if active.get() == "anime" { "nav-link active" } else { "nav-link" }>"Anime"</A>
                    <A href="/explore?type=4k" attr:class=move || if active.get() == "4k" { "nav-link active" } else { "nav-link" }>"4K"</A>
                    <A href="/football" attr:class=move || if active.get() == "football" { "nav-link active" } else { "nav-link" }>"Bóng đá"</A>
                </nav>
                <div class="header-tools">
                    <form class="search-form" role="search" on:submit=move |event| {
                        event.prevent_default();
                        let keyword = search.get_untracked().trim().to_string();
                        if !keyword.is_empty() {
                            let query = url::form_urlencoded::Serializer::new(String::new()).append_pair("q", &keyword).finish();
                            navigate(&format!("/search?{query}"), Default::default());
                        }
                    }>
                        <Icon name="search"/>
                        <input id="site-search" aria-label="Tìm phim" placeholder="Tên phim, tên gốc hoặc năm…" maxlength="120" prop:value=move || search.get() on:input=move |event| search.set(event_target_value(&event))/>
                        <kbd>"/"</kbd>
                    </form>
                    <A href="/library" attr:class="icon-button library-link" attr:aria-label="Danh sách của tôi"><Icon name="bookmark"/></A>
                    <button class="avatar" aria-label="Mở tùy chỉnh" title="Tùy chỉnh trải nghiệm" on:click=move |_| app.settings_open.set(true)>"F"<span/></button>
                </div>
            </div>
            <nav class="mobile-nav" aria-label="Danh mục phim">
                <A href="/" attr:class=move || if active.get()=="home" {"active"}else{""}>"Khám phá"</A><A href="/explore?type=single" attr:class=move || if active.get()=="single" {"active"}else{""}>"Phim lẻ"</A><A href="/explore?type=series" attr:class=move || if active.get()=="series" {"active"}else{""}>"Phim bộ"</A><A href="/explore?type=anime" attr:class=move || if active.get()=="anime" {"active"}else{""}>"Anime"</A><A href="/explore?type=4k" attr:class=move || if active.get()=="4k" {"active"}else{""}>"4K"</A><A href="/football" attr:class=move || if active.get()=="football" {"active"}else{""}>"Bóng đá"</A><A href="/library" attr:class=move || if active.get()=="library" {"active"}else{""}>"Của tôi"</A>
            </nav>
        </header>
    }
}

pub fn image_error(event: web_sys::ErrorEvent) {
    if let Some(image) = event
        .target()
        .and_then(|target| target.dyn_into::<web_sys::HtmlImageElement>().ok())
        && !image.src().ends_with("poster-placeholder.svg")
    {
        image.set_src("/assets/poster-placeholder.svg");
    }
}

pub fn language_label(language: &str) -> &'static str {
    let value = language.to_lowercase();
    if value.contains("lồng") || value.contains("long tieng") {
        "Lồng tiếng"
    } else if value.contains("thuyết") || value.contains("thuyet") {
        "Thuyết minh"
    } else if value.contains("vietsub") || value.contains("việt") {
        "Vietsub"
    } else {
        "Xem phim"
    }
}

#[component]
pub fn MovieCard(movie: Movie) -> impl IntoView {
    let app = state();
    let key = movie.key();
    let saved_movie = movie.clone();
    let saved = Memo::new(move |_| app.saved_keys.with(|keys| keys.contains(&key)));
    let href = movie.href();
    let label = if movie.episode_label.eq_ignore_ascii_case("trailer") {
        "Coming soon"
    } else {
        language_label(&movie.language)
    };
    let aria_label = format!("Xem {}", movie.title);
    let image_alt = movie.title.clone();
    view! {
        <article class="movie-card">
            <div class="poster-wrap">
                <A href=href.clone() attr:class="poster-link" attr:aria-label=aria_label>
                    <img class="poster" src=movie.poster alt=image_alt width="320" height="480" loading="lazy" decoding="async" on:error=image_error/>
                    <div class="poster-shade"/><span class="card-play"><Icon name="play"/></span>
                    <span class="language-badge">{label}</span>
                    {(!movie.quality.is_empty()).then(|| view! { <span class="quality-badge">{movie.quality}</span> })}
                </A>
                <button class="save-button" aria-label=move || if saved.get() { "Bỏ lưu phim" } else { "Lưu phim" } on:click=move |_| app.toggle_saved(&saved_movie)>
                    {move || if saved.get() { view! { <Icon name="check"/> }.into_any() } else { view! { <Icon name="plus"/> }.into_any() }}
                </button>
            </div>
            <A href=href attr:class="movie-title">{movie.title}</A>
            <div class="movie-meta"><span>{movie.year}</span><span class="meta-dot"/><span>{movie.provider.label()}</span><span>{if movie.episode_label.is_empty() { movie.original_title } else { movie.episode_label }}</span></div>
        </article>
    }
}

#[component]
pub fn MovieGrid(movies: Vec<Movie>) -> impl IntoView {
    view! { <div class="movie-grid"><For each=move || movies.clone() key=Movie::key children=|movie| view! { <MovieCard movie/> }/></div> }
}

#[component]
pub fn Skeleton() -> impl IntoView {
    view! { <div class="movie-grid skeleton-grid" aria-busy="true" aria-label="Đang tải danh sách phim">{(0..6).map(|_| view! { <div class="skeleton-card"><div/><span/><small/></div> }).collect_view()}</div> }
}

#[component]
pub fn ErrorPanel(message: String) -> impl IntoView {
    view! { <div class="empty-state error-state" role="alert"><span class="empty-icon"><Icon name="globe"/></span><h2>"Nguồn phim đang gián đoạn"</h2><p>{message}</p><div class="button-row"><button class="button button-primary" on:click=move |_| { if let Some(window) = web_sys::window() { let _ = window.location().reload(); } }>"Thử lại"</button><A href="/settings" attr:class="button button-secondary">"Chọn nguồn khác"</A></div></div> }
}

#[component]
pub fn EmptyState(title: String, message: String) -> impl IntoView {
    view! { <div class="empty-state"><span class="empty-icon"><Icon name="film"/></span><h2>{title}</h2><p>{message}</p><A href="/" attr:class="button button-primary">"Khám phá phim"<Icon name="arrow"/></A></div> }
}

#[component]
pub fn Footer() -> impl IntoView {
    let app = state();
    view! {
        <footer class="site-footer"><div><Brand/><p>"Một không gian nhỏ. Cả thế giới điện ảnh."</p></div><div class="footer-links"><A href="/explore">"Khám phá"</A><A href="/library">"Danh sách của tôi"</A><button on:click=move |_| app.settings_open.set(true)>"Tùy chỉnh"</button></div><span class="footer-note">"Dành cho những người yêu phim."</span></footer>
    }
}

#[component]
pub fn SettingsContent() -> impl IntoView {
    let app = state();
    let confirm = RwSignal::new(false);
    view! {
        <p class="eyebrow">"MAKE IT YOURS"</p><h2>"Góc xem phim của bạn"</h2><p class="muted">"Một chút điều chỉnh, để mỗi buổi xem đều vừa ý."</p>
        <div class="settings-section"><h3>"Nguồn nội dung"</h3><label class="source-picker"><span>"Danh mục phim"</span><select aria-label="Nguồn API" prop:value=move || app.preferences.get().provider.key() on:change=move |event| { if let Some(provider) = Provider::parse(&event_target_value(&event)) { app.preferences.update(|p| p.provider = provider); app.notify(format!("Đã chọn {}", provider.label())); } }><option value="phimapi">"PhimAPI · HLS & player nhúng"</option><option value="nguonc">"NguonC · Player nhúng"</option></select></label><p class="settings-help">"Nguồn quyết định phim, chất lượng, âm thanh và phụ đề có sẵn."</p></div>
        <div class="settings-section"><h3>"Trình phát"</h3>
            <label class="toggle-row"><span><strong>"Tự chuyển tập"</strong><small>"Đếm ngược 5 giây khi hết tập; luôn có thể hủy. Áp dụng player trực tiếp."</small></span><input type="checkbox" role="switch" prop:checked=move || app.preferences.get().auto_next on:change=move |event| app.preferences.update(|p| p.auto_next = event_target_checked(&event))/></label>
        </div>
        <div class="settings-section"><h3>"Không khí điện ảnh"</h3>
            <label class="toggle-row"><span><strong>"Hiệu ứng giao diện"</strong><small>"Chuyển cảnh nhẹ, không hiệu ứng hạt."</small></span><input type="checkbox" role="switch" prop:checked=move || app.preferences.get().effects on:change=move |event| app.preferences.update(|p| p.effects = event_target_checked(&event))/></label>
            <label class="toggle-row"><span><strong>"Âm thanh tương tác"</strong><small>"Một tiếng chạm rất khẽ."</small></span><input type="checkbox" role="switch" prop:checked=move || app.preferences.get().sound on:change=move |event| app.preferences.update(|p| p.sound = event_target_checked(&event))/></label>
            <label class="toggle-row"><span><strong>"Nhạc nền ambient"</strong><small>"Âm nền tối giản; tự dừng khi xem phim hoặc ẩn tab."</small></span><input type="checkbox" role="switch" prop:checked=move || app.preferences.get().music on:change=move |event| app.preferences.update(|p| p.music = event_target_checked(&event))/></label>
            <label class="toggle-row"><span><strong>"Raty, bạn đồng hành"</strong><small>"Một nhân vật nhỏ ở góc màn hình."</small></span><input type="checkbox" role="switch" prop:checked=move || app.preferences.get().mascot on:change=move |event| app.preferences.update(|p| p.mascot = event_target_checked(&event))/></label>
        </div>
        <div class="settings-section"><h3>"Dữ liệu trên thiết bị"</h3><p class="settings-help">"Danh sách và tiến độ xem lưu trong trình duyệt này, không đồng bộ sang thiết bị khác. Player nhúng có thể không lưu được tiến độ."</p><div class="settings-actions"><button class="button button-secondary" on:click=move |_| { leptos::task::spawn_local(async move { match clear_api_cache().await { Ok(()) => app.notify("Đã xóa cache danh mục"), Err(_) => app.notify("Trình duyệt chưa cho phép xóa cache") } }); }>"Xóa cache danh mục"</button><button class="text-button danger" on:click=move |_| { if confirm.get_untracked() { app.library.update(|library| library.history.clear()); confirm.set(false); app.notify("Đã xóa lịch sử xem"); } else { confirm.set(true); } }>{move || if confirm.get() { "Xác nhận xóa lịch sử" } else { "Xóa lịch sử xem" }}</button></div></div>
        <Show when=move || app.storage_error.get()><p class="notice" role="status">"Trình duyệt không cho lưu dữ liệu. Danh sách hiện chỉ giữ trong phiên này."</p></Show>
    }
}

#[component]
pub fn SettingsDialog() -> impl IntoView {
    let app = state();
    let dialog = NodeRef::<leptos::html::Dialog>::new();
    Effect::new(move |_| {
        if let Some(dialog) = dialog.get() {
            if app.settings_open.get() {
                let _ = dialog.show_modal();
            } else {
                dialog.close();
            }
        }
    });
    view! { <dialog id="settings-dialog" class="settings-dialog" node_ref=dialog aria-label="Tùy chỉnh trải nghiệm" on:cancel=move |_: web_sys::Event| app.settings_open.set(false) on:click=move |event| { if event.target() == event.current_target() { app.settings_open.set(false); } }><Show when=move || app.settings_open.get()><div class="settings-dialog-inner"><button class="icon-button dialog-close" aria-label="Đóng tùy chỉnh" on:click=move |_| app.settings_open.set(false)><Icon name="close"/></button><SettingsContent/></div></Show></dialog> }
}

#[component]
pub fn Mascot() -> impl IntoView {
    let app = state();
    let open = RwSignal::new(false);
    view! { <Show when=move || app.preferences.get().mascot><div class="mascot"><Show when=move || open.get()><div class="mascot-bubble"><strong>"Chào bạn, mình là Raty."</strong><p>"Tắt đèn một chút, để câu chuyện sáng lên."</p><button on:click=move |_| { app.settings_open.set(true); open.set(false); }>"Tùy chỉnh trải nghiệm"<Icon name="arrow"/></button></div></Show><button class="mascot-button" aria-label="Lời nhắn từ Raty" aria-expanded=move || open.get().to_string() on:click=move |_| open.update(|value| *value = !*value)><svg viewBox="0 0 64 64" width="46" height="46" fill="none" aria-hidden="true"><circle cx="17" cy="22" r="10" fill="#b9ada2"/><circle cx="47" cy="22" r="10" fill="#b9ada2"/><circle cx="17" cy="22" r="6" fill="#dfbfb5"/><circle cx="47" cy="22" r="6" fill="#dfbfb5"/><path d="M12 35c0-15 9-22 20-22s20 7 20 22c0 14-9 23-20 23S12 49 12 35Z" fill="#ddd2c5"/><path d="m18 14 28-4 2 10-28 4Z" fill="#28282e"/><path d="m20 14 5-1 5 9-5 1Zm12-2 5-1 5 9-5 1Z" fill="#f4b164"/><ellipse cx="25" cy="35" rx="2.1" ry="3.2" fill="#25242b"/><ellipse cx="40" cy="35" rx="2.1" ry="3.2" fill="#25242b"/><path d="m28 43 4 4 4-4Z" fill="#b97670"/><path d="M13 40 5 38m8 6-9 1m47-5 8-2m-8 6 9 1" stroke="#b9ada2" stroke-width="1.5" stroke-linecap="round"/></svg><span class="mascot-indicator"/></button></div></Show> }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn canonical_merges_watch_pages_and_first_page() {
        assert_eq!(
            canonical_path("/watch/phimapi/a", "server=1&episode=2"),
            "/movie/phimapi/a"
        );
        assert_eq!(
            canonical_path("/explore", "type=single&page=1"),
            "/explore?type=single"
        );
        assert_eq!(
            canonical_path("/explore", "?type=single&page=2"),
            "/explore?type=single&page=2"
        );
        assert_eq!(canonical_path("/", ""), "/");
    }
}
