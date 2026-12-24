use crate::{
    api,
    chat::ChatBox,
    components::{ErrorPanel, Icon},
    model::{safe_url, text},
    state,
};
use leptos::prelude::*;
use leptos_router::{
    components::A,
    hooks::{use_params_map, use_query_map},
};
use serde_json::Value;
use time::{OffsetDateTime, format_description::well_known::Rfc3339};
use unicode_normalization::UnicodeNormalization;
use wasm_bindgen::prelude::*;

const PPV: &str = "https://api.ppv.st/api/streams";
const STREAMFREE: &str = "https://strmfree.pk/api/v1/streams?category=soccer";
const ROCKY: &str = "https://rockyvideo.st/api/events.php?sport=football&limit=100";

fn external_player_only(value: &str) -> bool {
    url::Url::parse(value).is_ok_and(|url| {
        url.scheme() == "https"
            && url.host_str() == Some("streamer.st")
            && url.port_or_known_default() == Some(443)
            && url.username().is_empty()
            && url.password().is_none()
            && url.path().starts_with("/embed/")
    })
}

#[wasm_bindgen(module = "/public/bridge.js")]
extern "C" {
    #[wasm_bindgen(js_name = kickoffLabel)]
    fn kickoff_label(milliseconds: f64) -> String;
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum League {
    #[default]
    Epl,
    Vleague,
    Vleague2,
    Cup,
}
impl League {
    fn key(self) -> &'static str {
        match self {
            Self::Epl => "epl",
            Self::Vleague => "vleague",
            Self::Vleague2 => "vleague2",
            Self::Cup => "cup",
        }
    }
    fn id(self) -> &'static str {
        match self {
            Self::Epl => "4328",
            Self::Vleague => "4803",
            Self::Vleague2 => "5214",
            Self::Cup => "5200",
        }
    }
    fn name(self) -> &'static str {
        match self {
            Self::Epl => "Ngoại hạng Anh",
            Self::Vleague => "V.League 1",
            Self::Vleague2 => "V.League 2",
            Self::Cup => "Cúp Quốc gia",
        }
    }
    fn parse(value: &str) -> Self {
        match value {
            "vleague" => Self::Vleague,
            "vleague2" => Self::Vleague2,
            "cup" => Self::Cup,
            _ => Self::Epl,
        }
    }
    fn url(self, past: bool) -> String {
        format!(
            "https://www.thesportsdb.com/api/v1/json/123/{}?id={}",
            if past {
                "eventspastleague.php"
            } else {
                "eventsnextleague.php"
            },
            self.id()
        )
    }
}

#[derive(Clone, Debug, PartialEq)]
struct Match {
    id: String,
    league: String,
    home: String,
    away: String,
    home_badge: Option<String>,
    away_badge: Option<String>,
    starts: f64,
    home_score: String,
    away_score: String,
    status: String,
    venue: String,
}
impl Match {
    fn href(&self) -> String {
        format!("/football/watch/{}", self.id)
    }
    fn live(&self) -> bool {
        matches!(
            self.status.to_uppercase().as_str(),
            "1H" | "2H" | "HT" | "LIVE" | "IN PLAY" | "ET" | "P"
        )
    }
    fn finished(&self) -> bool {
        matches!(
            self.status.to_uppercase().as_str(),
            "FT" | "MATCH FINISHED" | "FINISHED" | "AET" | "PEN"
        )
    }
}

#[derive(Clone, Debug, PartialEq)]
struct Source {
    label: String,
    embed: String,
}
#[derive(Clone, Debug, PartialEq)]
struct Stream {
    id: String,
    provider: String,
    name: String,
    league: String,
    starts: f64,
    ends: f64,
    always: bool,
    sources: Vec<Source>,
}
impl Stream {
    fn href(&self) -> String {
        let mut url = url::Url::parse("https://local.invalid/football/live/").unwrap();
        url.path_segments_mut()
            .unwrap()
            .pop_if_empty()
            .push(&self.provider)
            .push(&self.id);
        url.path().into()
    }
    fn live(&self, now: f64) -> bool {
        self.always || (self.starts > 0.0 && self.starts <= now && self.ends > now)
    }
    fn provider_name(&self) -> &'static str {
        match self.provider.as_str() {
            "ppv" => "PPV",
            "streamfree" => "StreamFree",
            _ => "RockyVideo",
        }
    }
}

fn timestamp(value: &str) -> f64 {
    let value = if value.ends_with('Z') || value.get(10..).is_some_and(|v| v.contains(['+', '-'])) {
        value.to_string()
    } else {
        format!("{value}Z")
    };
    OffsetDateTime::parse(&value, &Rfc3339)
        .map(|v| v.unix_timestamp() as f64 * 1000.0)
        .unwrap_or(0.0)
}

fn matches_from(value: &Value) -> Result<Vec<Match>, String> {
    if value["events"].is_null() && value.get("events").is_some() {
        return Ok(vec![]);
    }
    let events = value["events"]
        .as_array()
        .ok_or("Nguồn lịch thi đấu trả dữ liệu không hợp lệ.")?;
    Ok(events
        .iter()
        .take(40)
        .filter_map(|v| {
            let id = text(v, "idEvent");
            if id.is_empty() || !id.bytes().all(|c| c.is_ascii_digit()) {
                return None;
            }
            let iso = text(v, "strTimestamp");
            Some(Match {
                id,
                league: text(v, "strLeague"),
                home: text(v, "strHomeTeam"),
                away: text(v, "strAwayTeam"),
                home_badge: safe_url(&text(v, "strHomeTeamBadge")),
                away_badge: safe_url(&text(v, "strAwayTeamBadge")),
                starts: timestamp(&iso),
                home_score: text(v, "intHomeScore"),
                away_score: text(v, "intAwayScore"),
                status: text(v, "strStatus"),
                venue: text(v, "strVenue"),
            })
        })
        .collect())
}

fn source(label: String, url: String) -> Option<Source> {
    Some(Source {
        label,
        embed: safe_url(&url)?,
    })
}

fn ppv_streams(value: &Value) -> Result<Vec<Stream>, String> {
    let groups = value["streams"]
        .as_array()
        .ok_or("PPV trả dữ liệu không hợp lệ.")?;
    let mut result = Vec::new();
    for group in groups.iter().filter(|g| {
        matches!(
            text(g, "category").to_lowercase().as_str(),
            "football" | "soccer"
        )
    }) {
        for v in group["streams"].as_array().into_iter().flatten().take(80) {
            let mut sources = source(text(v, "source_tag"), text(v, "iframe"))
                .into_iter()
                .collect::<Vec<_>>();
            for s in v["substreams"].as_array().into_iter().flatten().take(8) {
                if let Some(s) = source(text(s, "source_tag"), text(s, "iframe")) {
                    sources.push(s);
                }
            }
            if sources.is_empty() {
                continue;
            }
            result.push(Stream {
                id: text(v, "id"),
                provider: "ppv".into(),
                name: text(v, "name"),
                league: text(v, "tag"),
                starts: v["starts_at"].as_f64().unwrap_or(0.0) * 1000.0,
                ends: v["ends_at"].as_f64().unwrap_or(0.0) * 1000.0,
                always: v["always_live"]
                    .as_bool()
                    .unwrap_or_else(|| v["always_live"].as_u64() == Some(1)),
                sources,
            });
        }
    }
    Ok(result)
}

fn free_streams(value: &Value) -> Result<Vec<Stream>, String> {
    let items = value["streams"]
        .as_array()
        .ok_or("StreamFree trả dữ liệu không hợp lệ.")?;
    Ok(items
        .iter()
        .filter(|v| text(v, "category") == "soccer")
        .take(80)
        .filter_map(|v| {
            let mut sources = source("Nguồn chính".into(), text(v, "iframe"))
                .into_iter()
                .collect::<Vec<_>>();
            for s in v["additional_sources"]
                .as_array()
                .into_iter()
                .flatten()
                .take(8)
            {
                if s["live"] == false {
                    continue;
                }
                if let Some(s) = source(text(s, "quality"), text(s, "url")) {
                    sources.push(s);
                }
            }
            if sources.is_empty() {
                return None;
            }
            let starts = v["match_timestamp"].as_f64().unwrap_or(0.0) * 1000.0;
            Some(Stream {
                id: text(v, "stream_key"),
                provider: "streamfree".into(),
                name: text(v, "name"),
                league: text(v, "league"),
                starts,
                ends: starts + 3.0 * 3600000.0,
                always: false,
                sources,
            })
        })
        .collect())
}

fn rocky_streams(value: &Value) -> Result<Vec<Stream>, String> {
    let items = value["events"]
        .as_array()
        .ok_or("RockyVideo trả dữ liệu không hợp lệ.")?;
    Ok(items
        .iter()
        .take(80)
        .filter_map(|v| {
            let primary = source("Player nguồn".into(), text(v, "embed_url"))?;
            let name = if text(v, "title").is_empty() {
                text(v, "name")
            } else {
                text(v, "title")
            };
            if name.is_empty() {
                return None;
            }
            Some(Stream {
                id: text(v, "id"),
                provider: "rocky".into(),
                name,
                league: text(v, "league"),
                starts: timestamp(&text(v, "start_time")),
                ends: 0.0,
                always: false,
                sources: vec![primary],
            })
        })
        .collect())
}

fn team(value: &str) -> String {
    let mut normalized = value
        .nfd()
        .filter(|c| !unicode_normalization::char::is_combining_mark(*c))
        .flat_map(char::to_lowercase)
        .map(|c| if c == 'đ' { 'd' } else { c })
        .filter(|c| c.is_alphanumeric())
        .collect::<String>();
    for (name, alias) in [
        ("manchesterunited", "manutd"),
        ("manchesterutd", "manutd"),
        ("manunited", "manutd"),
        ("manchestercity", "mancity"),
        ("tottenhamhotspur", "tottenham"),
        ("wolverhamptonwanderers", "wolves"),
        ("brightonandhovealbion", "brighton"),
        ("brightonhovealbion", "brighton"),
        ("westhamunited", "westham"),
        ("newcastleunited", "newcastle"),
        ("leedsunited", "leeds"),
        ("nottmforest", "nottinghamforest"),
        ("afcbournemouth", "bournemouth"),
    ] {
        normalized = normalized.replace(name, alias);
    }
    normalized
        .strip_suffix("fc")
        .unwrap_or(&normalized)
        .to_string()
}
fn matching(event: &Match, stream: &Stream) -> bool {
    let name = team(&stream.name);
    let home = team(&event.home);
    let away = team(&event.away);
    !home.is_empty()
        && !away.is_empty()
        && name.contains(&home)
        && name.contains(&away)
        && event.starts > 0.0
        && stream.starts > 0.0
        && (event.starts - stream.starts).abs() <= 6.0 * 3600000.0
}

#[derive(Clone, Copy)]
struct Feeds {
    ppv: LocalResource<Result<Vec<Stream>, String>>,
    free: LocalResource<Result<Vec<Stream>, String>>,
    rocky: LocalResource<Result<Vec<Stream>, String>>,
}
impl Feeds {
    fn new(refresh: RwSignal<u32>) -> Self {
        let ppv = LocalResource::new(move || {
            refresh.track();
            async { ppv_streams(&api::get(PPV, 60).await?) }
        });
        let free = LocalResource::new(move || {
            refresh.track();
            async { free_streams(&api::get(STREAMFREE, 60).await?) }
        });
        let rocky = LocalResource::new(move || {
            refresh.track();
            async { rocky_streams(&api::get(ROCKY, 60).await?) }
        });
        Self { ppv, free, rocky }
    }
    fn items(self) -> Vec<Stream> {
        let mut items = [self.ppv.get(), self.free.get(), self.rocky.get()]
            .into_iter()
            .flatten()
            .filter_map(Result::ok)
            .flatten()
            .collect::<Vec<_>>();
        items.sort_by(|a, b| a.starts.total_cmp(&b.starts));
        items
    }
    fn loading(self) -> bool {
        self.ppv.get().is_none() || self.free.get().is_none() || self.rocky.get().is_none()
    }
    fn errors(self) -> Vec<String> {
        [self.ppv.get(), self.free.get(), self.rocky.get()]
            .into_iter()
            .flatten()
            .filter_map(Result::err)
            .collect()
    }
}

async fn refresh_feeds() {
    for url in [PPV, STREAMFREE, ROCKY] {
        api::invalidate(url).await;
    }
}

#[component]
pub fn Football() -> impl IntoView {
    let query = use_query_map();
    let league = Memo::new(move |_| League::parse(&query.read().get("league").unwrap_or_default()));
    let past = Memo::new(move |_| query.read().get("period").as_deref() == Some("recent"));
    let streams_tab = Memo::new(move |_| query.read().get("tab").as_deref() == Some("streams"));
    let refresh = RwSignal::new(0u32);
    let now = RwSignal::new(js_sys::Date::now());
    let feeds = Feeds::new(refresh);
    let games = LocalResource::new(move || {
        refresh.track();
        let url = league.get().url(past.get());
        async move { matches_from(&api::get(&url, 120).await?) }
    });
    let reload = move || {
        let url = league.get_untracked().url(past.get_untracked());
        leptos::task::spawn_local(async move {
            api::invalidate(&url).await;
            refresh_feeds().await;
            let _ = refresh.try_update(|v| *v += 1);
        });
    };
    let _poll = StoredValue::new_local(gloo_timers::callback::Interval::new(60000, move || {
        if web_sys::window()
            .and_then(|w| w.document())
            .is_some_and(|d| !d.hidden())
        {
            now.set(js_sys::Date::now());
            refresh.update(|v| *v += 1);
        }
    }));
    view! { <div class="page-shell page-top football-page"><section class="football-hero"><div><p class="eyebrow">"THE BEAUTIFUL GAME"</p><h1>"90 phút."<br/>"Hơn một trận đấu"<span class="heading-dot">"."</span></h1><p>"Ngoại hạng Anh, bóng đá Việt Nam và những khoảnh khắc không thể bỏ lỡ."</p></div><div class="pitch-art" aria-hidden="true"><div/><span>"MATCHDAY"</span></div></section>
        <div class="football-navigation"><nav aria-label="Giải bóng đá">{[League::Epl,League::Vleague,League::Vleague2,League::Cup].into_iter().map(|item| view! { <A href=format!("/football?league={}",item.key()) attr:class=move || if !streams_tab.get() && league.get() == item { "filter-tab active" } else { "filter-tab" }>{item.name()}</A> }).collect_view()}<A href="/football?tab=streams" attr:class=move || if streams_tab.get() { "filter-tab active" } else { "filter-tab" }>"Nguồn phát"</A></nav><button class="text-button" on:click=move |_| reload()>"Làm mới"<Icon name="arrow"/></button></div>
        <p class="football-time-note"><Icon name="clock"/>"Giờ hiển thị theo thiết bị của bạn. Nguồn phát thường xuất hiện sát giờ thi đấu."</p>
        <Show when=move || !streams_tab.get() fallback=move || view! { <section class="content-section"><div class="section-heading"><div><p class="eyebrow">"CHOOSE YOUR FEED"</p><h2>"Sân cỏ đang chờ bạn"</h2></div></div>{move || { let streams = feeds.items(); if streams.is_empty() { view! { <div class="sports-empty"><Icon name="globe"/><h3>{if feeds.loading() { "Đang tìm nguồn bóng đá…" } else { "Chưa có nguồn bóng đá trong thời điểm này" }}</h3><p>"Nguồn do các nhà cung cấp bên ngoài cập nhật. Bạn có thể xem lịch thi đấu hoặc làm mới sau."</p></div> }.into_any() } else { view! { <div class="football-stream-grid">{streams.into_iter().take(60).map(|stream| view! { <StreamCard stream now/> }).collect_view()}</div> }.into_any() } }}{move || (!feeds.errors().is_empty()).then(|| view! { <p class="notice">"Một số nhà cung cấp đang gián đoạn; các nguồn còn lại vẫn hiển thị."</p> })}</section> }>
            <div class="football-period"><A href=move || format!("/football?league={}",league.get().key()) attr:class=move || if !past.get() { "active" } else { "" }>"Sắp diễn ra"</A><A href=move || format!("/football?league={}&period=recent",league.get().key()) attr:class=move || if past.get() { "active" } else { "" }>"Kết quả gần đây"</A><span>"Lịch từ TheSportsDB"</span></div>
            {move || match games.get() { None => view! { <p class="sports-loading" aria-busy="true">"Đang tải lịch thi đấu…"</p> }.into_any(), Some(Err(message)) => view! { <ErrorPanel message/> }.into_any(), Some(Ok(games)) if games.is_empty() => view! { <div class="sports-empty"><Icon name="clock"/><h3>"Giải đấu chưa có lịch cập nhật"</h3><p>"Thử kết quả gần đây, giải khác hoặc danh sách nguồn phát."</p></div> }.into_any(), Some(Ok(games)) => view! { <div class="match-grid">{games.into_iter().map(|game| { let counted_game=game.clone(); let sources = Memo::new(move |_| feeds.items().iter().filter(|s| matching(&counted_game,s)).count()); view! { <MatchCard game sources/> } }).collect_view()}</div> }.into_any() }}
        </Show>
        <p class="sports-provider-note">"Nguồn tổng hợp: PPV · StreamFree · RockyVideo. Có nguồn không đồng nghĩa trận đấu đã bắt đầu hoặc phát được tại mọi khu vực."</p>
    </div> }
}

#[component]
fn TeamBadge(name: String, image: Option<String>) -> impl IntoView {
    let initial = name.chars().next().unwrap_or('⚽').to_string();
    view! { <div class="team-badge">{image.map(|url| view! { <img src=url alt="" width="42" height="42" loading="lazy" decoding="async"/> }).map(IntoAny::into_any).unwrap_or_else(|| view! { <span>{initial}</span> }.into_any())}</div> }
}

#[component]
fn MatchCard(game: Match, sources: Memo<usize>) -> impl IntoView {
    let live = game.live();
    let finished = game.finished();
    let href = game.href();
    let score = if !game.home_score.is_empty() && !game.away_score.is_empty() {
        format!("{} : {}", game.home_score, game.away_score)
    } else {
        "VS".into()
    };
    view! { <article class="match-card"><div class="match-top"><span>{game.league.clone()}</span><span class=if live { "match-status live" } else { "match-status" }>{if live { "Đang diễn ra" } else if finished { "Kết thúc" } else { "Sắp tới" }}</span></div><div class="match-teams"><div><TeamBadge name=game.home.clone() image=game.home_badge/><h3>{game.home}</h3></div><strong>{score}</strong><div><TeamBadge name=game.away.clone() image=game.away_badge/><h3>{game.away}</h3></div></div><div class="match-bottom"><span>{kickoff_label(game.starts)}</span><A href=href attr:class="match-watch">{move || if sources.get() > 0 { format!("{} nguồn xem",sources.get()) } else { "Tìm nguồn xem".into() }}<Icon name="arrow"/></A></div></article> }
}

#[component]
fn StreamCard(stream: Stream, now: RwSignal<f64>) -> impl IntoView {
    let status_stream = stream.clone();
    view! { <A href=stream.href() attr:class="football-stream-card"><div><span class="eyebrow">{stream.league.clone()}</span><span class="stream-provider">{stream.provider_name()}</span></div><h3>{stream.name.clone()}</h3><p>{move || if status_stream.live(now.get()) { "Đang trong giờ phát".into() } else { kickoff_label(status_stream.starts) }}</p><div><span>{format!("{} lựa chọn nguồn",stream.sources.len())}</span><span class="stream-watch-label">"Mở player"<Icon name="play"/></span></div></A> }
}

#[component]
pub fn FootballWatch() -> impl IntoView {
    state::set_watching(true);
    on_cleanup(|| {
        state::dispose_player();
        state::set_watching(false);
    });
    let params = use_params_map();
    let refresh = RwSignal::new(0u32);
    let feeds = Feeds::new(refresh);
    let event = LocalResource::new(move || {
        let id = params.read().get("id").unwrap_or_default();
        async move {
            if id.is_empty() || !id.bytes().all(|c| c.is_ascii_digit()) {
                return Err("Mã trận đấu không hợp lệ.".into());
            }
            matches_from(
                &api::get(
                    &format!("https://www.thesportsdb.com/api/v1/json/123/lookupevent.php?id={id}"),
                    120,
                )
                .await?,
            )
            .and_then(|mut games| games.pop().ok_or("Không tìm thấy trận đấu.".into()))
        }
    });
    view! { <div class="page-shell page-top sports-watch-page">{move || match event.get() {
        None=>view! { <p class="sports-loading">"Đang mở sân đấu…"</p> }.into_any(),
        Some(Err(message))=>view! { <ErrorPanel message/> }.into_any(),
        Some(Ok(event))=>{
            let filter_event=event.clone();
            let streams=Memo::new(move |_|feeds.items().into_iter().filter(|stream|matching(&filter_event,stream)).collect::<Vec<_>>());
            view! { <SportsWatchBody
                room=Signal::stored(format!("football:{}",event.id))
                heading=Signal::stored(format!("{} — {}",event.home,event.away))
                subtitle=Signal::stored(format!("{} · {}",event.league,kickoff_label(event.starts)))
                starts=Signal::stored(event.starts)
                streams loading=Signal::derive(move ||feeds.loading()) venue=event.venue/>
            }.into_any()
        }
    }}</div> }
}

#[component]
pub fn FootballLive() -> impl IntoView {
    state::set_watching(true);
    on_cleanup(|| state::set_watching(false));
    let params = use_params_map();
    let refresh = RwSignal::new(0u32);
    let feeds = Feeds::new(refresh);
    let provider = Memo::new(move |_| params.read().get("provider").unwrap_or_default());
    let id = Memo::new(move |_| params.read().get("id").unwrap_or_default());
    let streams = Memo::new(move |_| {
        feeds
            .items()
            .into_iter()
            .filter(|stream| stream.id == id.get() && stream.provider == provider.get())
            .collect::<Vec<_>>()
    });
    let heading = Signal::derive(move || {
        streams
            .get()
            .first()
            .map(|stream| stream.name.clone())
            .unwrap_or_else(|| {
                if feeds.loading() {
                    "Đang tìm nguồn phát…".into()
                } else {
                    "Nguồn đã kết thúc hoặc chưa sẵn sàng".into()
                }
            })
    });
    let subtitle = Signal::derive(move || {
        streams
            .get()
            .first()
            .map(|stream| stream.league.clone())
            .unwrap_or_default()
    });
    let room = Signal::derive(move || format!("football:{}:{}", provider.get(), id.get()));
    view! { <div class="page-shell page-top sports-watch-page"><SportsWatchBody room heading subtitle starts=Signal::stored(0.0) streams loading=Signal::derive(move ||feeds.loading()) venue=String::new()/></div> }
}

#[component]
fn SportsWatchBody(
    room: Signal<String>,
    heading: Signal<String>,
    subtitle: Signal<String>,
    starts: Signal<f64>,
    streams: Memo<Vec<Stream>>,
    loading: Signal<bool>,
    venue: String,
) -> impl IntoView {
    let selected = RwSignal::new(None::<String>);
    let activated_for = RwSignal::new(None::<String>);
    let preview_for = RwSignal::new(None::<String>);
    let now = RwSignal::new(js_sys::Date::now());
    let _clock = StoredValue::new_local(gloo_timers::callback::Interval::new(30000, move || {
        now.set(js_sys::Date::now())
    }));
    let scheduled = Memo::new(move |_| starts.get() > now.get());
    Effect::new(move |_| {
        let _ = room.get();
        if let Some(window) = web_sys::window() {
            window.scroll_to_with_x_and_y(0.0, 0.0);
        }
    });
    let choices = Memo::new(move |_| {
        streams
            .get()
            .into_iter()
            .flat_map(|stream| {
                let provider = stream.provider_name();
                stream.sources.into_iter().map(move |source| Source {
                    label: format!("{provider} · {}", source.label),
                    ..source
                })
            })
            .collect::<Vec<_>>()
    });
    let active = Memo::new(move |_| {
        let items = choices.get();
        selected
            .get()
            .and_then(|url| items.iter().find(|source| source.embed == url).cloned())
            .or_else(|| items.first().cloned())
    });
    Effect::new(move |_| {
        if let Some(source) = active.get()
            && selected.get_untracked().as_deref() != Some(source.embed.as_str())
        {
            selected.set(Some(source.embed));
        }
    });
    Effect::new(move |_| {
        if let Some(document) = web_sys::window().and_then(|window| window.document()) {
            document.set_title(&format!("{} · Bóng đá · FilmRatHay", heading.get()));
        }
    });
    view! {
        <A href="/football" attr:class="back-link"><Icon name="back"/>"Về sân bóng"</A>
        <div class="watch-heading"><div><p class="eyebrow">"EVERY MOMENT MATTERS"</p><h1>{move ||heading.get()}</h1><p>{move ||subtitle.get()}</p></div></div>
        <Show when=move || scheduled.get()><p class="source-status" role="status"><Icon name="clock"/>"Trận chưa bắt đầu. Nguồn có thể chỉ mở sát giờ bóng lăn; lịch có nguồn xem chưa bảo đảm đang phát trực tiếp."</p></Show>
        <div class="watch-layout"><div class="watch-main">
            <div class="player-frame">{move ||if let Some(source)=active.get() {
                let external=source.embed.clone();
                let frame=if scheduled.get() && preview_for.get().as_deref() != Some(room.get().as_str()) {
                    view! { <div class="player-empty provider-gate"><Icon name="clock"/><h2>"Chờ giờ bóng lăn"</h2><p>"Chưa đến giờ thi đấu. Kiểm tra nguồn lúc này có thể chưa có video; bạn không cần tải lại cả trang."</p><button class="button button-secondary" on:click=move |_| preview_for.set(Some(room.get_untracked()))>"Kiểm tra nguồn trước giờ đấu"</button></div> }.into_any()
                } else if external_player_only(&source.embed) {
                    if activated_for.get().as_deref() == Some(room.get().as_str()) {
                        view! { <iframe class="embed-player" src=source.embed.clone() title="Player bóng đá của nguồn" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"/> }.into_any()
                    } else {
                        view! { <div class="player-empty provider-gate"><Icon name="info"/><h2>"Phát player trong web"</h2><p>"Nguồn này cần bỏ sandbox để chạy. Chỉ tải sau khi bạn bấm; có thể có quảng cáo hoặc pop-up."</p><button class="button button-primary" on:click=move |_| activated_for.set(Some(room.get_untracked()))><Icon name="play"/>"Phát trong web"</button><a class="text-button" href=source.embed.clone() target="_blank" rel="noopener noreferrer">"Mở player ở tab mới"</a></div> }.into_any()
                    }
                } else {
                    view! { <iframe class="embed-player" src=source.embed.clone() title="Player bóng đá của nguồn" allow="fullscreen; picture-in-picture; encrypted-media" allowfullscreen sandbox="allow-scripts allow-same-origin allow-presentation" referrerpolicy="strict-origin-when-cross-origin"/> }.into_any()
                };
                view! { {frame}<div class="embed-note"><span>{source.label}</span><a class="source-external-link" href=external target="_blank" rel="noopener noreferrer">"Mở nguồn ở tab mới"</a></div> }.into_any()
            } else {
                view! { <div class="player-empty"><Icon name="globe"/><h2>{if loading.get() {"Đang kiểm tra các nguồn…"}else{"Chưa có nguồn khớp trận đấu này"}}</h2><p>"Nguồn có thể xuất hiện sát giờ bóng lăn. Chúng mình không tự ghép một trận khác vào đây."</p><A href="/football?tab=streams" attr:class="button button-primary">"Xem các nguồn bóng đá"</A></div> }.into_any()
            }}</div>
            <div class="sports-source-list"><h2>"Chọn nguồn xem"</h2>
                <For each=move ||choices.get() key=|source|source.embed.clone() children=move |source| {
                    let url=source.embed;
                    let active_url=url.clone();
                    view! { <button class=move ||if selected.get().as_deref()==Some(active_url.as_str()) {"server-tab active"}else{"server-tab"} on:click=move |_| { activated_for.set(None); preview_for.set(None); selected.set(Some(url.clone())); }>{source.label}</button> }
                }/>
            </div>
            <p class="watch-hint">"Player do nguồn bên ngoài cung cấp, có thể có quảng cáo hoặc giới hạn nhúng/khu vực. Nếu nguồn không hiển thị, hãy đổi lựa chọn hoặc mở nguồn ở tab mới."</p>
            {(!venue.is_empty()).then(||view! { <p class="football-time-note">"Sân vận động: "{venue}</p> })}
        </div><div class="watch-sidebar">{move ||view! { <ChatBox room=room.get()/> }}</div></div>
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    #[test]
    fn external_player_detection_is_exact_https_host_only() {
        assert!(external_player_only("https://streamer.st/embed/match"));
        for url in [
            "http://streamer.st/embed/match",
            "https://streamer.st.evil.test/embed/match",
            "https://evil.test/streamer.st/embed/match",
            "https://user@streamer.st/embed/match",
            "https://streamer.st:444/embed/match",
            "https://streamer.st/account",
        ] {
            assert!(
                !external_player_only(url),
                "unexpected external player: {url}"
            );
        }
    }
    #[test]
    fn utc_schedule_and_empty_league_are_normalized() {
        let value = json!({"events":[{"idEvent":"42","strHomeTeam":"Hà Nội","strAwayTeam":"Đà Nẵng","strTimestamp":"2026-12-25T11:00:00","strStatus":"NS"}]});
        let games = matches_from(&value).unwrap();
        assert_eq!(games[0].starts, timestamp("2026-12-25T11:00:00Z"));
        assert!(games[0].starts > 0.0);
        assert!(!games[0].live());
        assert!(matches_from(&json!({"events":null})).unwrap().is_empty());
        assert!(matches_from(&json!({})).is_err());
    }
    #[test]
    fn source_parser_excludes_nfl_and_unsafe_embed() {
        let value = json!({"streams":[{"category":"American Football","streams":[{"id":1,"iframe":"https://bad.test/player"}]},{"category":"Football","streams":[{"id":2,"name":"A vs B","iframe":"https://video.test/embed","substreams":[{"iframe":"javascript:alert(1)"}]}]}]});
        let streams = ppv_streams(&value).unwrap();
        assert_eq!(streams.len(), 1);
        assert_eq!(streams[0].sources.len(), 1);
        assert!(free_streams(&json!({"streams":[]})).unwrap().is_empty());
    }
    #[test]
    fn matching_requires_both_teams_and_same_time_window() {
        let game=matches_from(&json!({"events":[{"idEvent":"42","strHomeTeam":"Công An Hà Nội","strAwayTeam":"Đà Nẵng","strTimestamp":"2026-12-25T11:00:00"}]})).unwrap().remove(0);
        let mut stream = Stream {
            id: "1".into(),
            provider: "ppv".into(),
            name: "Cong An Ha Noi vs Da Nang".into(),
            league: String::new(),
            starts: game.starts,
            ends: 0.0,
            always: false,
            sources: vec![],
        };
        assert!(matching(&game, &stream));
        stream.starts += 86400000.0;
        assert!(!matching(&game, &stream));
        stream.starts = game.starts;
        stream.name = "Cong An Ha Noi vs Another Team".into();
        assert!(!matching(&game, &stream));
    }
}
