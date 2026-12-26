use crate::{
    api::{self, Listing},
    components::*,
    model::{Catalog, Movie, MovieDetail, Provider, Subtitle, trailer_embed},
    state::{self, Progress, state},
};
use leptos::prelude::*;
use leptos_router::{
    components::A,
    hooks::{use_navigate, use_params_map, use_query_map},
};
use wasm_bindgen::{JsCast, closure::Closure};

fn title(value: &str) {
    if let Some(document) = web_sys::window().and_then(|window| window.document()) {
        let title = format!("{value} · FilmRatHay");
        document.set_title(&title);
        set_head_meta(&document, "property", "og:title", &title);
        set_head_meta(&document, "name", "twitter:title", &title);
    }
}
pub(crate) fn set_head_meta(
    document: &web_sys::Document,
    attribute: &str,
    key: &str,
    content: &str,
) {
    let selector = format!("meta[{attribute}=\"{key}\"]");
    let element = document
        .query_selector(&selector)
        .ok()
        .flatten()
        .or_else(|| {
            let element = document.create_element("meta").ok()?;
            element.set_attribute(attribute, key).ok()?;
            document.head()?.append_child(&element).ok()?;
            Some(element)
        });
    if let Some(element) = element {
        let _ = element.set_attribute("content", content);
    }
}
fn description(value: &str) {
    if let Some(document) = web_sys::window().and_then(|window| window.document()) {
        let value = value.trim();
        if value.is_empty() {
            return;
        }
        set_head_meta(&document, "name", "description", value);
        set_head_meta(&document, "property", "og:description", value);
        set_head_meta(&document, "name", "twitter:description", value);
    }
}
fn social_image(value: &str) {
    if let Some(document) = web_sys::window().and_then(|window| window.document())
        && !value.is_empty()
    {
        set_head_meta(&document, "property", "og:image", value);
        set_head_meta(&document, "name", "twitter:image", value);
    }
}
#[component]
fn CastCard(name: String) -> impl IntoView {
    let initial = name.chars().next().unwrap_or('?').to_string();
    let node = NodeRef::<leptos::html::Div>::new();
    let lookup = name.clone();
    Effect::new(move |_| {
        if let Some(element) = node.get() {
            state::observe_portrait(element.unchecked_ref(), &lookup);
            on_cleanup(move || state::dispose_portrait(element.unchecked_ref()));
        }
    });
    view! {
        <div class="cast-item" node_ref=node>
            <div class="cast-avatar"><span aria-hidden="true">{initial}</span></div>
            <p>{name}</p>
        </div>
    }
}

#[component]
fn TrailerButton(url: String) -> impl IntoView {
    let dialog = NodeRef::<leptos::html::Dialog>::new();
    let open = RwSignal::new(false);
    let embed = StoredValue::new(trailer_embed(&url));
    view! {
        <button class="button button-secondary" on:click=move |_| {
            open.set(true);
            if let Some(dialog) = dialog.get() { let _ = dialog.show_modal(); }
        }><Icon name="play"/>"Xem trailer"</button>
        <dialog class="trailer-dialog" node_ref=dialog aria-label="Trailer phim"
            on:cancel=move |_: web_sys::Event| open.set(false) on:close=move |_: web_sys::Event| open.set(false)
            on:click=move |event| { if event.target() == event.current_target() { open.set(false); if let Some(dialog) = dialog.get() { dialog.close(); } } }>
            <header><h2>"Trailer phim"</h2><button class="icon-button" aria-label="Đóng trailer" autofocus on:click=move |_| { open.set(false); if let Some(dialog) = dialog.get() { dialog.close(); } }><Icon name="close"/></button></header>
            <Show when=move || open.get()>
                {move || match embed.get_value() {
                    Some(src) => view! { <iframe class="trailer-frame" src=src title="Trình phát trailer" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen sandbox="allow-scripts allow-same-origin allow-presentation" referrerpolicy="strict-origin-when-cross-origin"/> }.into_any(),
                    None => view! { <p class="trailer-fallback">"Nguồn này chưa hỗ trợ phát nhúng. Mở link gốc để xem trailer."</p> }.into_any(),
                }}
                <footer><span>"Nếu player không phát được:"</span><a href=url.clone() target="_blank" rel="noopener noreferrer">"Mở trailer tại nguồn"<Icon name="arrow"/></a></footer>
            </Show>
        </dialog>
    }
}
fn episode_title(value: &str) -> String {
    if value.chars().all(|c| c.is_ascii_digit()) && !value.is_empty() {
        format!("Tập {value}")
    } else {
        value.to_string()
    }
}

fn listing_href(listing: &Listing, page: u32) -> String {
    let mut query = url::form_urlencoded::Serializer::new(String::new());
    let path = match listing {
        Listing::Search(keyword) => {
            query.append_pair("q", keyword);
            "/search"
        }
        Listing::Genre(slug) => {
            query.append_pair("genre", slug);
            "/explore"
        }
        Listing::Movies => {
            query.append_pair("type", "single");
            "/explore"
        }
        Listing::Series => {
            query.append_pair("type", "series");
            "/explore"
        }
        Listing::Anime => {
            query.append_pair("type", "anime");
            "/explore"
        }
        Listing::Uhd => {
            query.append_pair("type", "4k");
            "/explore"
        }
        Listing::New => "/explore",
    };
    query.append_pair("page", &page.max(1).to_string());
    format!("{path}?{}", query.finish())
}

fn movie_resource() -> LocalResource<Result<MovieDetail, String>> {
    let params = use_params_map();
    LocalResource::new(move || {
        let provider = params
            .read()
            .get("provider")
            .and_then(|p| Provider::parse(&p));
        let slug = params.read().get("slug").unwrap_or_default();
        async move {
            match provider {
                Some(provider) => api::detail(provider, slug).await,
                None => Err("Nguồn phim không được hỗ trợ.".into()),
            }
        }
    })
}

#[component]
pub fn Home() -> impl IntoView {
    title("Một thế giới, ngàn thước phim");
    let app = state();
    let provider = Memo::new(move |_| app.preferences.get().provider);
    let updated = RwSignal::new(0u32);
    let catalog = LocalResource::new(move || {
        updated.track();
        api::catalog_cached(provider.get(), Listing::New, 1, updated)
    });
    view! { <div class="home-page">{move || match catalog.get() {
        None => view! { <div class="hero hero-loading"><div class="hero-content"><p class="eyebrow">"YOUR NEXT GREAT STORY"</p><h1>"Đêm nay,"<br/>"mình xem gì?"</h1><p>"Một thế giới, ngàn thước phim. Đang tìm câu chuyện dành cho bạn…"</p></div></div><div class="page-shell"><Skeleton/></div> }.into_any(),
        Some(Err(message)) => view! { <div class="page-shell page-top"><ErrorPanel message/></div> }.into_any(),
        Some(Ok(catalog)) => view! { <HomeContent catalog/> }.into_any(),
    }}</div> }
}

#[component]
fn Hero(movie: Movie) -> impl IntoView {
    let app = state();
    let saved_movie = movie.clone();
    let language = language_label(&movie.language);
    view! {
        <section class="hero" aria-label="Phim nổi bật">
            <img class="hero-image" src=movie.backdrop.clone() alt="" width="1600" height="900" fetchpriority="high" decoding="async" on:error=image_error/>
            <div class="hero-gradient"/><div class="hero-grain"/>
            <div class="hero-content"><div class="hero-kicker"><span class="live-dot"/>"CÂU CHUYỆN MỚI, MỖI NGÀY"</div>
                <div class="hero-type"><span>"MỚI CẬP NHẬT"</span><i/>"LỰA CHỌN HÔM NAY"</div>
                <h1>{movie.title.clone()}</h1><p class="hero-original">{movie.original_title.clone()}</p>
                <div class="hero-metadata"><span>{movie.year.clone()}</span>{(!movie.quality.is_empty()).then(|| view! { <span class="outline-badge">{movie.quality.clone()}</span> })}<span>{language}</span><span class="meta-dot"/><span>{movie.provider.label()}</span></div>
                <p class="hero-description">"Rời xa những ồn ào. Dành một khoảng trời cho câu chuyện tiếp theo, và để điện ảnh đưa bạn đi."</p>
                <div class="hero-actions"><A href=movie.watch_href(0, 0) attr:class="button button-primary button-large"><Icon name="play"/>"Xem ngay"</A><A href=movie.href() attr:class="button button-glass button-large"><Icon name="info"/>"Thông tin phim"</A><button class="hero-save icon-button" aria-label="Lưu phim nổi bật" on:click=move |_| app.toggle_saved(&saved_movie)><Icon name="plus"/></button></div>
                <div class="hero-caption"><span class="small-rule"/>"MỘT THẾ GIỚI, NGÀN THƯỚC PHIM"</div>
            </div>
            <div class="hero-side-note"><span>"FRH ORIGINAL EXPERIENCE"</span><span>"01 / KHÁM PHÁ"</span></div>
            <div class="hero-bottom"><span>"SCROLL TO DISCOVER"</span><span class="scroll-line"/><span>"KÉO XUỐNG ĐỂ KHÁM PHÁ"</span></div>
        </section>
    }
}

#[component]
fn HomeContent(catalog: Catalog) -> impl IntoView {
    let Some(featured) = catalog.movies.first().cloned() else {
        return view! { <div class="page-shell"><EmptyState title="Nguồn chưa có phim".to_string() message="Chọn nguồn khác trong tùy chỉnh để tiếp tục khám phá.".to_string()/></div> }.into_any();
    };
    let first = catalog.movies.iter().take(12).cloned().collect::<Vec<_>>();
    let second = catalog
        .movies
        .iter()
        .skip(12)
        .take(12)
        .cloned()
        .collect::<Vec<_>>();
    view! {
        <Hero movie=featured/>
        <div class="page-shell home-content">
            <div class="discovery-strip"><div><Icon name="sparkle"/><span>"Luôn có một bộ phim dành cho tâm trạng của bạn."</span></div><A href="/explore">"Tìm phim của bạn"<Icon name="arrow"/></A></div>
            <AdSlot placement="home-top"/>
            <ResumeSection/>
            <section class="content-section"><div class="section-heading"><div><p class="eyebrow">"FRESH OFF THE SCREEN"</p><h2>"Mới lên sóng"<span class="heading-dot">"."</span></h2></div><A href="/explore" attr:class="see-all">"Xem tất cả"<Icon name="arrow"/></A></div><MovieGrid movies=first/></section>
            <section class="content-section"><div class="section-heading"><div><p class="eyebrow">"PICK YOUR MOOD"</p><h2>"Hôm nay, bạn muốn…"</h2></div><span class="section-aside">"Chọn một cảm xúc. Bắt đầu một hành trình."</span></div>
                <div class="genre-grid">
                    <A href="/explore?genre=hanh-dong" attr:class="genre-card genre-action"><span class="genre-number">"01"</span><div><small>"THÊM CHÚT ADRENALINE"</small><h3>"Bùng nổ"<br/>"cảm xúc"</h3><span>"Hành động"<Icon name="arrow"/></span></div><Icon name="sparkle" class="genre-art"/></A>
                    <A href="/explore?genre=tinh-cam" attr:class="genre-card genre-romance"><span class="genre-number">"02"</span><div><small>"CHO NHỮNG TRÁI TIM"</small><h3>"Chậm lại,"<br/>"để yêu"</h3><span>"Tình cảm"<Icon name="arrow"/></span></div><span class="genre-heart" aria-hidden="true">"♡"</span></A>
                    <A href="/explore?genre=kinh-di" attr:class="genre-card genre-horror"><span class="genre-number">"03"</span><div><small>"DÁM TẮT ĐÈN KHÔNG?"</small><h3>"Hồi hộp"<br/>"từng giây"</h3><span>"Kinh dị"<Icon name="arrow"/></span></div><span class="genre-eye" aria-hidden="true">"◉"</span></A>
                    <A href="/explore?type=anime" attr:class="genre-card genre-anime"><span class="genre-number">"04"</span><div><small>"TRÍ TƯỞNG TƯỢNG CẤT CÁNH"</small><h3>"Thế giới"<br/>"không giới hạn"</h3><span>"Hoạt hình"<Icon name="arrow"/></span></div><Icon name="globe" class="genre-art"/></A>
                </div>
            </section>
            {(!second.is_empty()).then(|| view! { <section class="content-section"><div class="section-heading"><div><p class="eyebrow">"STORIES WORTH YOUR TIME"</p><h2>"Thêm những câu chuyện"</h2></div><A href="/explore?page=2" attr:class="see-all">"Khám phá tiếp"<Icon name="arrow"/></A></div><MovieGrid movies=second/></section> })}
            <section class="editorial-banner"><div class="banner-orbit" aria-hidden="true"/><p class="eyebrow">"PRESS PLAY. FEEL EVERYTHING."</p><h2>"Đôi khi, một bộ phim hay"<br/>"là tất cả những gì bạn cần."</h2><A href="/explore" attr:class="button button-primary">"Tìm câu chuyện tiếp theo"<Icon name="arrow"/></A><span class="banner-mark" aria-hidden="true">"f."</span></section>
        </div>
    }.into_any()
}

#[component]
fn ResumeSection() -> impl IntoView {
    let app = state();
    let history = move || {
        app.library
            .get()
            .history
            .into_iter()
            .filter(|p| p.position > 5.0 && p.percent() < 95.0)
            .take(4)
            .collect::<Vec<_>>()
    };
    view! { <Show when=move || !history().is_empty()><section class="content-section resume-section"><div class="section-heading"><div><p class="eyebrow">"PICK UP WHERE YOU LEFT OFF"</p><h2>"Câu chuyện còn dang dở"</h2></div><A href="/library" attr:class="see-all">"Lịch sử xem"<Icon name="arrow"/></A></div><div class="resume-grid"><For each=history key=|item| item.movie.key() children=|progress| { let percent = progress.percent(); view! { <A href=progress.href() attr:class="resume-card"><div class="resume-image"><img src=progress.movie.backdrop alt="" width="480" height="270" loading="lazy" decoding="async" on:error=image_error/><span class="card-play"><Icon name="play"/></span><div class="progress-track"><span style=format!("width:{percent}%")/></div></div><h3>{progress.movie.title}</h3><p>{progress.episode_name}<span>" · "{format!("{} phút đã xem", (progress.position / 60.0) as u32)}</span></p></A> } }/></div></section></Show> }
}

#[component]
fn SearchEmpty(keyword: String) -> impl IntoView {
    let trailer = format!(
        "https://www.youtube.com/results?search_query={}",
        url::form_urlencoded::byte_serialize(format!("{} trailer", keyword).as_bytes())
            .collect::<String>()
    );
    view! {
        <div class="empty-state coming-soon" role="status">
            <span class="empty-icon"><Icon name="film"/></span>
            <h2>"Chưa tìm thấy câu chuyện này"</h2>
            <p>{format!("Chưa tìm thấy “{keyword}” trong các nguồn phản hồi. Thử tên gốc hoặc bỏ năm; chưa đủ dữ liệu để xác nhận phim sắp ra mắt.")}</p>
            <div class="button-row"><a class="button button-primary" href=trailer target="_blank" rel="noopener noreferrer"><Icon name="play"/>"Tìm trailer trên YouTube"</a><A href="/explore" attr:class="button button-secondary">"Khám phá phim khác"</A></div>
        </div>
    }
}

#[component]
pub fn Explore() -> impl IntoView {
    let app = state();
    let query = use_query_map();
    let navigate = use_navigate();
    let listing = Memo::new(move |_| {
        let query = query.read();
        if let Some(keyword) = query.get("q").filter(|s| !s.trim().is_empty()) {
            Listing::Search(keyword.chars().take(120).collect())
        } else if let Some(genre) = query.get("genre") {
            Listing::Genre(genre)
        } else {
            match query.get("type").as_deref() {
                Some("single") => Listing::Movies,
                Some("series") => Listing::Series,
                Some("anime") => Listing::Anime,
                Some("4k") => Listing::Uhd,
                _ => Listing::New,
            }
        }
    });
    let page = Memo::new(move |_| {
        query
            .read()
            .get("page")
            .and_then(|p| p.parse::<u32>().ok())
            .unwrap_or(1)
            .clamp(1, 10000)
    });
    let heading = Memo::new(move |_| match listing.get() {
        Listing::Search(keyword) => format!("Kết quả cho “{keyword}”"),
        Listing::Movies => "Điện ảnh, trọn vẹn trong một tập".into(),
        Listing::Series => "Những câu chuyện dài hơi".into(),
        Listing::Anime => "Thế giới của trí tưởng tượng".into(),
        Listing::Uhd => "Phim 4K, nét đến từng khung hình".into(),
        Listing::Genre(slug) => match slug.as_str() {
            "hanh-dong" => "Bùng nổ cùng hành động",
            "tinh-cam" => "Chạm đến những trái tim",
            "kinh-di" => "Hồi hộp đến phút cuối",
            _ => "Khám phá theo thể loại",
        }
        .into(),
        Listing::New => "Cả thế giới điện ảnh, ở đây".into(),
    });
    Effect::new(move |_| title(&heading.get()));
    let provider = Memo::new(move |_| app.preferences.get().provider);
    let updated = RwSignal::new(0u32);
    let catalog = LocalResource::new(move || {
        updated.track();
        let provider = provider.get();
        let listing = listing.get();
        let page = page.get();
        async move {
            if let Listing::Search(keyword) = listing {
                api::search_all(keyword, page).await
            } else {
                api::catalog_cached(provider, listing, page, updated).await
            }
        }
    });
    view! {
        <div class="page-shell page-top explore-page"><div class="page-heading"><p class="eyebrow">"FIND YOUR NEXT FAVORITE"</p><h1>{move || heading.get()}<span class="heading-dot">"."</span></h1><p>"Có những thước phim đang đợi đúng người xem. Có thể là bạn."</p></div>
            <div class="filter-bar"><div class="filter-tabs"><A href="/explore" attr:class="filter-tab">"Tất cả"</A><A href="/explore?type=single" attr:class="filter-tab">"Phim lẻ"</A><A href="/explore?type=series" attr:class="filter-tab">"Phim bộ"</A><A href="/explore?type=anime" attr:class="filter-tab">"Hoạt hình"</A><A href="/explore?type=4k" attr:class="filter-tab">"4K"</A></div><div class="filter-controls"><select aria-label="Lọc theo thể loại" on:change=move |event| { let slug = event_target_value(&event); navigate(&if slug.is_empty() { "/explore".into() } else { listing_href(&Listing::Genre(slug), 1) }, Default::default()); }><option value="">"Thể loại"</option><option value="hanh-dong">"Hành động"</option><option value="tinh-cam">"Tình cảm"</option><option value="kinh-di">"Kinh dị"</option><option value="hai-huoc">"Hài hước"</option><option value="vien-tuong">"Viễn tưởng"</option><option value="tam-ly">"Tâm lý"</option><option value="tai-lieu">"Tài liệu"</option></select><button class="source-chip" on:click=move |_| app.settings_open.set(true)><span class="live-dot"/>{move || if matches!(listing.get(), Listing::Search(_)) { "Mọi nguồn" } else { if listing.get() == Listing::Uhd { Provider::Open } else { app.preferences.get().provider }.label() }}</button></div></div>
            {move || catalog.get().and_then(Result::ok).map(|catalog| catalog.notices.into_iter().map(|notice| view! { <p class="source-notice" role="status">{notice}</p> }).collect_view())}
            {move || match catalog.get() {
                None => view! { <Skeleton/> }.into_any(),
                Some(Err(message)) => view! { <ErrorPanel message/><A href="/explore" attr:class="text-button reset-filter">"Xóa bộ lọc"</A> }.into_any(),
                Some(Ok(catalog)) if catalog.movies.is_empty() => match listing.get() {
                    Listing::Search(keyword) => view! { <SearchEmpty keyword/> }.into_any(),
                    _ => view! { <EmptyState title="Chưa tìm thấy câu chuyện này".to_string() message="Thử tên gốc, một từ khóa ngắn hơn hoặc đổi nguồn nội dung.".to_string()/> }.into_any(),
                },
                Some(Ok(catalog)) => { let current = catalog.page; let pages = catalog.total_pages; view! { <div class="results-label"><span>{if catalog.total > 0 { format!("{} phim đang chờ khám phá", catalog.total) } else { "Danh sách mới cập nhật".into() }}</span><span>{format!("Trang {current} / {pages}")}</span></div><MovieGrid movies=catalog.movies/> }.into_any() },
            }}
            {move || catalog.get().and_then(Result::ok).filter(|catalog| catalog.total_pages > 1).map(|catalog| { let current = catalog.page; let pages = catalog.total_pages; view! { <nav class="pagination" aria-label="Phân trang"><A href=listing_href(&listing.get(), current.saturating_sub(1)) attr:class={if current <= 1 { "button button-secondary disabled" } else { "button button-secondary" }} attr:aria-disabled=(current <= 1).to_string()><Icon name="back"/>"Trang trước"</A><span>{current}<i>" / "{pages}</i></span><A href=listing_href(&listing.get(), (current+1).min(pages)) attr:class={if current >= pages { "button button-secondary disabled" } else { "button button-secondary" }} attr:aria-disabled=(current >= pages).to_string()>"Trang sau"<Icon name="arrow"/></A></nav> } })}
        </div>
    }
}

#[component]
pub fn Detail() -> impl IntoView {
    let detail = movie_resource();
    view! { {move || match detail.get() { None => view! { <div class="page-shell page-top"><Skeleton/></div> }.into_any(), Some(Err(message)) => view! { <div class="page-shell page-top"><ErrorPanel message/></div> }.into_any(), Some(Ok(detail)) => view! { <DetailContent detail/> }.into_any() }} }
}

#[component]
fn DetailContent(detail: MovieDetail) -> impl IntoView {
    title(&detail.movie.title);
    description(&detail.overview);
    social_image(&detail.movie.backdrop);
    let app = state();
    let movie = detail.movie.clone();
    let save_movie = movie.clone();
    let key = movie.key();
    let server = RwSignal::new(0usize);
    let servers = StoredValue::new(detail.servers.clone());
    let episode_movie = movie.clone();
    let overview_open = RwSignal::new(false);
    let has_episodes = detail.servers.iter().any(|s| {
        s.episodes
            .iter()
            .any(|ep| ep.hls.is_some() || ep.embed.is_some())
    });
    let coming_soon = detail.coming_soon;
    let trailer = detail.trailer.clone();
    view! {
        <div class="detail-page"><div class="detail-backdrop"><img src=movie.backdrop.clone() alt="" width="1600" height="900" fetchpriority="high" on:error=image_error/><div/></div>
            <div class="page-shell detail-content"><A href="/explore" attr:class="back-link"><Icon name="back"/>"Quay lại khám phá"</A>
                <section class="detail-hero"><img class="detail-poster" src=movie.poster.clone() alt=movie.title.clone() width="320" height="480" on:error=image_error/><div class="detail-info"><p class="eyebrow">{movie.provider.label()}" PRESENTS"</p><h1>{movie.title.clone()}</h1><p class="detail-original">{movie.original_title.clone()}</p><div class="detail-tags"><span>{movie.year.clone()}</span>{(!movie.quality.is_empty()).then(|| view! { <span class="outline-badge">{movie.quality.clone()}</span> })}<span>{detail.duration}</span><span>{movie.episode_label.clone()}</span></div><div class="genre-tags">{detail.genres.iter().map(|tag| view! { <span>{tag.name.clone()}</span> }).collect_view()}</div><p class="detail-language"><Icon name="volume"/>{movie.language.clone()}</p><div class="button-row">{if has_episodes { view! { <A href=movie.watch_href(0, 0) attr:class="button button-primary button-large"><Icon name="play"/>"Bắt đầu xem"</A> }.into_any() } else { view! { <span class="availability-label">{if coming_soon { "Coming soon · Sắp có" } else { "Chưa có bản phát" }}</span> }.into_any() }}{trailer.clone().map(|url| view! { <TrailerButton url/> })}<button class="button button-secondary button-large" on:click=move |_| app.toggle_saved(&save_movie)>{move || if app.saved_keys.with(|keys| keys.contains(&key)) { "✓ Đã thêm vào danh sách" } else { "+ Danh sách của tôi" }}</button></div></div></section>
                <div class="detail-columns"><div><section class="detail-section"><p class="eyebrow">"THE STORY"</p><h2>"Một chút về câu chuyện"</h2><p class=move || if overview_open.get() { "overview expanded" } else { "overview" }>{if detail.overview.is_empty() { "Nguồn chưa cung cấp nội dung giới thiệu cho phim này.".into() } else { detail.overview.clone() }}</p>{(detail.overview.len() > 450).then(|| view! { <button class="text-button" on:click=move |_| overview_open.update(|v| *v = !*v)>{move || if overview_open.get() { "Thu gọn" } else { "Đọc thêm" }}</button> })}</section>
                    <section class="detail-section"><div class="section-heading"><div><p class="eyebrow">"READY WHEN YOU ARE"</p><h2>"Chọn một tập, bắt đầu thôi"</h2></div></div><div class="server-tabs">{detail.servers.iter().enumerate().map(|(index, source)| { let name = source.name.clone(); view! { <button class=move || if server.get() == index { "server-tab active" } else { "server-tab" } on:click=move |_| server.set(index)>{name}</button> } }).collect_view()}</div><div class="episode-grid">{move || servers.with_value(|sources| sources.get(server.get()).map(|source| source.episodes.iter().enumerate().filter(|(_, ep)| ep.hls.is_some() || ep.embed.is_some()).take(36).map(|(index, ep)| { let label = episode_title(&ep.name); view! { <A href=episode_movie.watch_href(server.get(), index) attr:class="episode-button">{label}</A> } }).collect_view()).into_any())}</div>{(!has_episodes).then(|| view! { <p class="muted">"Nguồn chưa cập nhật tập phim."</p> })}{has_episodes.then(|| view! { <A href=movie.watch_href(0, 0) attr:class="text-button all-episodes">"Mở trình xem và toàn bộ tập phim"<Icon name="arrow"/></A> })}</section>
                    {(!detail.casts.is_empty()).then(|| view! { <section class="detail-section"><p class="eyebrow">"THE FACES BEHIND THE STORY"</p><h2>"Những gương mặt trong phim"</h2><div class="cast-list">{detail.casts.iter().take(12).map(|name| view! { <CastCard name=name.clone()/> }).collect_view()}</div><p class="cast-credit">Ảnh hồ sơ lấy từ Wikimedia Commons khi có dữ liệu.</p></section> })}
                </div><aside class="film-facts"><h3>"Thông tin phim"</h3><dl><dt>"Nguồn"</dt><dd>{movie.provider.label()}</dd><dt>"Đạo diễn"</dt><dd>{if detail.director.is_empty() { "Đang cập nhật".into() } else { detail.director.join(", ") }}</dd><dt>"Quốc gia"</dt><dd>{if detail.countries.is_empty() { "Đang cập nhật".into() } else { detail.countries.iter().map(|t| t.name.clone()).collect::<Vec<_>>().join(", ") }}</dd><dt>"Ngôn ngữ"</dt><dd>{movie.language}</dd><dt>"Chất lượng"</dt><dd>{if movie.quality.is_empty() { "Theo nguồn phát".into() } else { movie.quality }}</dd></dl><div class="fact-note"><Icon name="info"/><p>"Âm thanh, phụ đề và chất lượng tùy thuộc từng nguồn phát."</p></div></aside></div>
            </div>
        </div>
    }
}

#[component]
pub fn Watch() -> impl IntoView {
    state::prepare_player();
    let detail = movie_resource();
    state::set_watching(true);
    on_cleanup(|| {
        state::dispose_player();
        state::set_watching(false);
    });
    view! { <div class="page-shell page-top watch-page">{move || match detail.get() { None => view! { <Skeleton/> }.into_any(), Some(Err(message)) => view! { <ErrorPanel message/> }.into_any(), Some(Ok(detail)) if !detail.servers.iter().any(|server| server.episodes.iter().any(|ep| ep.hls.is_some() || ep.embed.is_some())) => view! { <DetailContent detail/> }.into_any(), Some(Ok(detail)) => view! { <WatchContent detail/> }.into_any() }}</div> }
}

#[component]
fn NativePlayer(
    movie: Movie,
    source: String,
    server: usize,
    episode: usize,
    episode_name: String,
    subtitles: Vec<Subtitle>,
    on_error: Callback<()>,
) -> impl IntoView {
    let app = state();
    let node = NodeRef::<leptos::html::Video>::new();
    let resume = app
        .library
        .with_untracked(|library| library.resume_position(&movie, server, episode, &episode_name));
    let callback = StoredValue::new_local(Closure::wrap(Box::new(
        move |position: f64, duration: f64| {
            app.library.update(|library| {
                library.update_progress(Progress {
                    movie: movie.clone(),
                    episode_name: episode_name.clone(),
                    server,
                    episode,
                    position,
                    duration,
                    updated_at: js_sys::Date::now(),
                })
            });
        },
    ) as Box<dyn FnMut(f64, f64)>));
    let error_callback = StoredValue::new_local(Closure::wrap(
        Box::new(move || on_error.run(())) as Box<dyn FnMut()>
    ));
    on_cleanup(state::dispose_player);
    Effect::new(move |_| {
        if node.get().is_none() {
            return;
        }
        let source = source.clone();
        let callback = callback.with_value(|callback| {
            callback
                .as_ref()
                .unchecked_ref::<js_sys::Function>()
                .clone()
        });
        let subtitles = serde_json::to_string(&subtitles).unwrap_or_else(|_| "[]".into());
        let error_callback = error_callback.with_value(|callback| {
            callback
                .as_ref()
                .unchecked_ref::<js_sys::Function>()
                .clone()
        });
        leptos::task::spawn_local(async move {
            if state::mount_player(
                "main-video",
                &source,
                resume,
                &callback,
                &subtitles,
                &error_callback,
            )
            .await
            .is_err()
            {
                app.notify("Không khởi tạo được player. Hãy thử player nhúng.");
            }
        });
    });
    view! {
        <div class="native-player">
            <video id="main-video" node_ref=node controls playsinline autoplay preload="metadata" crossorigin="anonymous" aria-label="Trình phát phim"/>
            <div id="player-status" class="player-status" role="status" aria-live="polite"><span data-player-status-text>"Đang chuẩn bị player…"</span><button id="retry-player" class="button button-secondary" hidden>"Thử lại video"</button></div>
            <div id="next-up" class="next-up" role="status" aria-live="polite" hidden>
                <div><strong>"Tập tiếp theo"</strong><p>"Tự phát sau "<span id="next-up-seconds">"5"</span>" giây"</p></div>
                <div class="next-up-actions"><button id="cancel-next" class="button button-secondary">"Hủy chuyển tập"</button><button id="play-next-now" class="button button-primary">"Xem ngay tập tiếp"</button></div>
            </div>
        </div>
        <div class="player-controls">
            <label>"Chất lượng"<select id="quality-select" disabled><option>"Tự động"</option></select></label>
            <label>"Âm thanh"<select id="audio-select" disabled><option>"Theo nguồn"</option></select></label>
            <label>"Phụ đề"<select id="caption-select" disabled><option>"Theo nguồn"</option></select></label>
            <label>"Tốc độ"<select id="speed-select" aria-label="Tốc độ phát"><option value="0.5">"0,5×"</option><option value="0.75">"0,75×"</option><option value="1" selected>"1×"</option><option value="1.25">"1,25×"</option><option value="1.5">"1,5×"</option><option value="1.75">"1,75×"</option><option value="2">"2×"</option></select></label>
            <button class="text-button subtitle-button" on:click=move |_| state::choose_subtitle()>"+ Mở tệp phụ đề"</button>
        </div>
        <div class="player-tools">
            <label class="auto-next-option"><input id="auto-next" type="checkbox" role="switch" prop:checked=move || app.preferences.get().auto_next on:change=move |event| app.preferences.update(|p| p.auto_next = event_target_checked(&event))/><span>"Tự chuyển tập"</span></label>
            <details class="player-shortcuts"><summary>"Phím tắt player"</summary><p>"Space / K: phát, dừng · J / L: lùi, tới 10 giây · ← / →: 5 giây · M: tắt tiếng · F: toàn màn hình. Phím tắt tạm ngừng khi nhập chat hoặc tìm kiếm."</p></details>
        </div>
    }
}

#[component]
fn WatchContent(detail: MovieDetail) -> impl IntoView {
    title(&format!("Đang xem {}", detail.movie.title));
    description(&detail.overview);
    social_image(&detail.movie.backdrop);
    let query = use_query_map();
    let navigate = use_navigate();
    let source_data = StoredValue::new(detail.servers.clone());
    let server = Memo::new(move |_| {
        query
            .read()
            .get("server")
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(0)
            .min(source_data.with_value(|v| v.len().saturating_sub(1)))
    });
    let episode = Memo::new(move |_| {
        query
            .read()
            .get("episode")
            .and_then(|v| v.parse::<usize>().ok())
            .unwrap_or(0)
            .min(source_data.with_value(|v| {
                v.get(server.get())
                    .map(|s| s.episodes.len().saturating_sub(1))
                    .unwrap_or(0)
            }))
    });
    let active = Memo::new(move |_| {
        source_data.with_value(|v| {
            v.get(server.get())
                .and_then(|s| s.episodes.get(episode.get()))
                .cloned()
        })
    });
    let same_episode = move |target: usize| {
        let name = active.get_untracked().map(|episode| episode.name);
        source_data
            .with_value(|servers| {
                servers
                    .get(target)?
                    .episodes
                    .iter()
                    .position(|episode| Some(&episode.name) == name.as_ref())
            })
            .unwrap_or(0)
    };
    let use_embed = RwSignal::new(false);
    let embedded =
        Memo::new(move |_| use_embed.get() || active.get().is_some_and(|e| e.hls.is_none()));
    let group = RwSignal::new(0usize);
    let episode_search = RwSignal::new(String::new());
    let source_movie = detail.movie.clone();
    let player_movie = detail.movie.clone();
    let next_movie = detail.movie.clone();
    let episode_movie = detail.movie.clone();
    let subtitles = detail.subtitles.clone();
    view! {
        <A href=detail.movie.href() attr:class="back-link"><Icon name="back"/>"Thông tin phim"</A>
        <div class="watch-heading"><div><p class="eyebrow">"LIGHTS OFF. STORY ON."</p><h1>{detail.movie.title.clone()}</h1><p>{move || active.get().map(|e| episode_title(&e.name)).unwrap_or_else(|| "Chưa có tập phim".into())}<span>" · "{detail.movie.provider.label()}</span></p></div><span class="watch-language"><Icon name="volume"/>{detail.movie.language}</span></div>
        <div class="watch-layout"><div class="watch-main"><div class="player-frame"><For
            each=move || vec![(server.get(), episode.get(), embedded.get(), active.get())]
            key=|(server, episode, embedded, _)| (*server, *episode, *embedded)
            children=move |(current_server, current_episode, is_embedded, current)| {
            let Some(current) = current else { return view! { <div class="player-empty"><Icon name="film"/><h2>"Tập phim chưa sẵn sàng"</h2><p>"Chọn một server khác hoặc quay lại sau."</p></div> }.into_any(); };
            if current.hls.is_none() && current.embed.is_none() { return view! { <div class="player-empty"><h2>"Nguồn chưa có URL phát cho tập này"</h2><p>"Chọn tập hoặc server khác để tiếp tục."</p></div> }.into_any(); }
            if is_embedded {
                if let Some(embed) = current.embed { view! { <iframe class="embed-player" src=embed title="Player của nguồn phim" allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen sandbox="allow-scripts allow-same-origin allow-presentation" referrerpolicy="strict-origin-when-cross-origin"/><p class="embed-note">"Bạn đang dùng player của nguồn. Phụ đề và tiến độ do player này quản lý."</p> }.into_any() }
                else { view! { <div class="player-empty"><h2>"Nguồn này chưa có player nhúng"</h2><button class="button button-primary" on:click=move |_| use_embed.set(false)>"Dùng player trực tiếp"</button></div> }.into_any() }
            } else {
                let can_fallback_to_embed = current.embed.is_some();
                let fallback = Callback::new(move |_| {
                    if can_fallback_to_embed {
                        use_embed.set(true);
                    }
                });
                view! { <NativePlayer movie=player_movie.clone() source=current.hls.unwrap_or_default() server=current_server episode=current_episode episode_name=current.name subtitles=subtitles.clone() on_error=fallback/> }.into_any()
            }
        }/></div><div class="watch-toolbar"><div class="player-mode"><button class=move || if !embedded.get() { "active" } else { "" } disabled=move || active.get().is_none_or(|e| e.hls.is_none()) on:click=move |_| use_embed.set(false)>"Player trực tiếp"</button><button class=move || if embedded.get() { "active" } else { "" } disabled=move || active.get().is_none_or(|e| e.embed.is_none()) on:click=move |_| use_embed.set(true)>"Player nhúng"</button></div>{move || source_data.with_value(|sources| sources.get(server.get()).and_then(|s| (episode.get() + 1 < s.episodes.len()).then(|| view! { <A href=next_movie.watch_href(server.get(), episode.get()+1) attr:id="next-episode" attr:class="text-button">"Tập tiếp theo"<Icon name="arrow"/></A> })))}</div><div class="watch-hint"><Icon name="info"/><p>"Nếu phim tải lâu, hãy thử player nhúng hoặc chọn server khác. Chất lượng và phụ đề hiển thị theo những gì nguồn cung cấp."</p></div></div>
            <div class="watch-sidebar"><crate::chat::ChatBox room=format!("movie:{}:{}", detail.movie.provider.key(), detail.movie.slug)/><aside class="episode-panel"><div class="episode-panel-heading"><h2>"Danh sách tập"</h2><span>{move || source_data.with_value(|v| v.get(server.get()).map(|s| s.episodes.len()).unwrap_or(0))}" tập"</span></div><label class="watch-server-label">"Nguồn phát"<select aria-label="Chọn server" prop:value=move || server.get().to_string() on:change=move |event| { let index = event_target_value(&event).parse::<usize>().unwrap_or(0); let target = same_episode(index); group.set(target / 100); use_embed.set(false); state::dispose_player(); navigate(&source_movie.watch_href(index, target), Default::default()); }>{detail.servers.iter().enumerate().map(|(index, server)| view! { <option value=index.to_string()>{server.name.clone()}</option> }).collect_view()}</select></label>
                <input class="episode-search" aria-label="Tìm tập phim" placeholder="Tìm số hoặc tên tập…" prop:value=move || episode_search.get() on:input=move |event| episode_search.set(event_target_value(&event))/>
                <div class="episode-groups">{move || source_data.with_value(|v| v.get(server.get()).map(|s| (0..s.episodes.len().div_ceil(100)).map(|index| view! { <button class=move || if group.get() == index { "active" } else { "" } on:click=move |_| group.set(index)>{format!("{}–{}", index*100+1, ((index+1)*100).min(s.episodes.len()))}</button> }).collect_view()))}</div>
                <div class="episode-grid watch-episodes">{move || { let filter = episode_search.get().to_lowercase(); source_data.with_value(|v| v.get(server.get()).map(|s| s.episodes.iter().enumerate().filter(|(index, ep)| if filter.is_empty() { *index / 100 == group.get() } else { ep.name.to_lowercase().contains(&filter) }).take(100).map(|(index, ep)| { let label = episode_title(&ep.name); view! { <A href=episode_movie.watch_href(server.get(), index) attr:class={if episode.get() == index { "episode-button active" } else { "episode-button" }} attr:aria-current={if episode.get() == index { "true" } else { "false" }}>{label}</A> } }).collect_view())) }}</div>
            </aside></div>
        </div>
    }
}

#[component]
pub fn LibraryPage() -> impl IntoView {
    title("Danh sách của tôi");
    let app = state();
    let history_tab = RwSignal::new(false);
    view! { <div class="page-shell page-top library-page"><div class="page-heading"><p class="eyebrow">"YOUR LITTLE CINEMA"</p><h1>"Góc điện ảnh của bạn"<span class="heading-dot">"."</span></h1><p>"Những bộ phim muốn xem, và những câu chuyện vẫn còn dang dở."</p></div><div class="filter-tabs library-tabs"><button class=move || if !history_tab.get() { "filter-tab active" } else { "filter-tab" } on:click=move |_| history_tab.set(false)><Icon name="bookmark"/>"Muốn xem"<span>{move || app.library.get().saved.len()}</span></button><button class=move || if history_tab.get() { "filter-tab active" } else { "filter-tab" } on:click=move |_| history_tab.set(true)><Icon name="clock"/>"Lịch sử xem"<span>{move || app.library.get().history.len()}</span></button></div>
        {move || if history_tab.get() { let history = app.library.get().history; if history.is_empty() { view! { <EmptyState title="Câu chuyện của bạn bắt đầu từ đây".to_string() message="Xem bằng player trực tiếp để lưu tiến độ và tiếp tục vào lần sau.".to_string()/> }.into_any() } else { view! { <div class="history-list">{history.into_iter().map(|progress| { let key = progress.movie.key(); let percent = progress.percent(); let href = progress.href(); let image = progress.movie.backdrop.clone(); view! { <article class="history-item"><A href=href.clone()><img src=image alt="" width="240" height="135" loading="lazy" decoding="async" on:error=image_error/></A><div><A href=progress.href()>{progress.movie.title.clone()}</A><p>{progress.episode_name.clone()}" · "{format!("{} / {} phút", (progress.position/60.0) as u32, (progress.duration/60.0) as u32)}</p><div class="progress-track"><span style=format!("width:{percent}%")/></div></div><A href=href attr:class="icon-button" attr:aria-label="Tiếp tục xem"><Icon name="play"/></A><button class="icon-button" aria-label="Xóa khỏi lịch sử" on:click=move |_| app.library.update(|library| library.history.retain(|p| p.movie.key() != key))><Icon name="close"/></button></article> } }).collect_view()}</div> }.into_any() } } else { let saved = app.library.get().saved; if saved.is_empty() { view! { <EmptyState title="Để dành những thước phim hay".to_string() message="Nhấn dấu + trên một bộ phim. Chúng mình sẽ giữ nó ở đây, đợi khi bạn có thời gian.".to_string()/> }.into_any() } else { view! { <MovieGrid movies=saved/> }.into_any() } }}
        <p class="local-note"><Icon name="info"/>"Danh sách được lưu trên trình duyệt này."</p>
    </div> }
}

#[component]
pub fn SettingsPage() -> impl IntoView {
    title("Tùy chỉnh");
    view! { <div class="page-shell page-top settings-page"><SettingsContent/></div> }
}

#[component]
pub fn NotFound() -> impl IntoView {
    title("Không tìm thấy trang");
    view! { <div class="page-shell page-top"><EmptyState title="Lạc sang một câu chuyện khác rồi".to_string() message="Trang này không tồn tại. Quay về để tìm một bộ phim hay nhé.".to_string()/></div> }
}
