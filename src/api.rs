use crate::model::{Catalog, MovieDetail, Provider, normalize_catalog, normalize_detail};
use gloo_net::http::Request;
use leptos::prelude::{RwSignal, Update};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;
use web_sys::AbortController;

#[wasm_bindgen(module = "/public/bridge.js")]
extern "C" {
    #[wasm_bindgen(catch, js_name = cacheGet)]
    async fn cache_get(key: &str) -> Result<JsValue, JsValue>;
    #[wasm_bindgen(catch, js_name = cacheStale)]
    async fn cache_stale(key: &str) -> Result<JsValue, JsValue>;
    #[wasm_bindgen(catch, js_name = cachePut)]
    async fn cache_put(key: &str, value: &str, ttl: u32) -> Result<(), JsValue>;
    #[wasm_bindgen(catch, js_name = takePrefetch)]
    async fn take_prefetch(url: &str) -> Result<JsValue, JsValue>;
    #[wasm_bindgen(catch, js_name = cacheDelete)]
    async fn cache_delete(key: &str) -> Result<(), JsValue>;
}

pub(crate) async fn invalidate(url: &str) {
    let _ = cache_delete(url).await;
}

const CATALOG_TTL: u32 = 300;
const MAX_BODY: usize = 3_000_000;

#[derive(Clone, Debug, PartialEq)]
pub enum Listing {
    New,
    Movies,
    Series,
    Anime,
    Uhd,
    Genre(String),
    Search(String),
}

fn open_movies() -> Value {
    serde_json::from_str(include_str!("open_movies.json")).expect("open_movies.json hợp lệ")
}

pub fn list_url(provider: Provider, listing: &Listing, page: u32) -> Result<String, String> {
    let page = page.clamp(1, 10000);
    let mut url = match (provider, listing) {
        (Provider::Open, _) | (_, Listing::Uhd) => return Err("Danh sách phim mở có sẵn trong ứng dụng, không gọi API.".into()),
        (Provider::PhimApi, Listing::New) => url::Url::parse("https://phimapi.com/danh-sach/phim-moi-cap-nhat").unwrap(),
        (Provider::PhimApi, Listing::Movies) => url::Url::parse("https://phimapi.com/v1/api/danh-sach/phim-le").unwrap(),
        (Provider::PhimApi, Listing::Series) => url::Url::parse("https://phimapi.com/v1/api/danh-sach/phim-bo").unwrap(),
        (Provider::PhimApi, Listing::Anime) => url::Url::parse("https://phimapi.com/v1/api/danh-sach/hoat-hinh").unwrap(),
        (Provider::PhimApi, Listing::Genre(slug)) => {
            let mut url = url::Url::parse("https://phimapi.com/v1/api/the-loai/").unwrap();
            url.path_segments_mut().unwrap().pop_if_empty().push(slug); url
        },
        (Provider::PhimApi, Listing::Search(_)) => url::Url::parse("https://phimapi.com/v1/api/tim-kiem").unwrap(),
        (Provider::NguonC, Listing::New) => url::Url::parse("https://phim.nguonc.com/api/films/phim-moi-cap-nhat").unwrap(),
        (Provider::NguonC, Listing::Search(_)) => url::Url::parse("https://phim.nguonc.com/api/films/search").unwrap(),
        (Provider::NguonC, _) => return Err("NguonC hiện hỗ trợ danh sách mới và tìm kiếm. Chọn PhimAPI để lọc thể loại hoặc loại phim.".into()),
    };
    {
        let mut query = url.query_pairs_mut();
        query.append_pair("page", &page.to_string());
        if provider == Provider::PhimApi {
            query.append_pair("limit", "24");
        }
        if let Listing::Search(keyword) = listing {
            query.append_pair("keyword", keyword);
        }
    }
    Ok(url.into())
}

fn cached_value(cached: Result<JsValue, JsValue>) -> Option<Value> {
    serde_json::from_str(&cached.ok()?.as_string()?).ok()
}

pub(crate) async fn get(url: &str, ttl: u32) -> Result<Value, String> {
    if let Some(value) = cached_value(cache_get(url).await) {
        return Ok(value);
    }
    let (body, value) = request(url).await?;
    // Cache is best effort: private mode/quota failures must not break playback.
    let cache_key = url.to_string();
    wasm_bindgen_futures::spawn_local(async move {
        let _ = cache_put(&cache_key, &body, ttl).await;
    });
    Ok(value)
}

async fn request(url: &str) -> Result<(String, Value), String> {
    if let Some(body) = take_prefetch(url).await.ok().and_then(|v| v.as_string())
        && body.len() <= MAX_BODY
        && let Ok(value) = serde_json::from_str(&body)
    {
        return Ok((body, value));
    }
    let controller = AbortController::new().map_err(|_| "Trình duyệt không hỗ trợ hủy request.")?;
    let timeout_controller = controller.clone();
    let timeout = gloo_timers::callback::Timeout::new(10000, move || timeout_controller.abort());
    let response = Request::get(url).abort_signal(Some(&controller.signal())).send().await.map_err(|_| "Không kết nối được API. Kiểm tra mạng hoặc chọn nguồn khác; trình duyệt có thể đang chặn CORS.")?;
    if !response.ok() {
        return Err(format!(
            "Nguồn trả HTTP {}. Vui lòng thử lại sau hoặc đổi nguồn.",
            response.status()
        ));
    }
    let body = response
        .text()
        .await
        .map_err(|_| "Không đọc được dữ liệu nguồn.")?;
    drop(timeout);
    if body.len() > MAX_BODY {
        return Err("Dữ liệu nguồn vượt giới hạn cho phép.".into());
    }
    let value =
        serde_json::from_str(&body).map_err(|_| "API trả dữ liệu không phải JSON hợp lệ.")?;
    Ok((body, value))
}

/// Trả ngay danh mục đã lưu dù hết hạn, rồi tải bản mới ở nền. `updated` chỉ tăng khi danh mục
/// thật sự đổi và bản mới đã nằm trong cache, nên lần đọc lại không tạo vòng lặp tải.
pub async fn catalog_cached(
    provider: Provider,
    listing: Listing,
    page: u32,
    updated: RwSignal<u32>,
) -> Result<Catalog, String> {
    if provider == Provider::Open || listing == Listing::Uhd {
        return catalog(provider, listing, page).await;
    }
    let url = list_url(provider, &listing, page)?;
    if let Some(value) = cached_value(cache_get(&url).await) {
        return normalize_catalog(&value, provider);
    }
    let stale = cached_value(cache_stale(&url).await)
        .and_then(|value| normalize_catalog(&value, provider).ok());
    let Some(stale) = stale else {
        return catalog(provider, listing, page).await;
    };
    let shown = stale.clone();
    wasm_bindgen_futures::spawn_local(async move {
        if let Ok((body, value)) = request(&url).await
            && let Ok(fresh) = normalize_catalog(&value, provider)
        {
            let _ = cache_put(&url, &body, CATALOG_TTL).await;
            if fresh != shown && cached_value(cache_get(&url).await).is_some() {
                let _ = updated.try_update(|version| *version += 1);
            }
        }
    });
    Ok(stale)
}

pub async fn catalog(provider: Provider, listing: Listing, page: u32) -> Result<Catalog, String> {
    if provider == Provider::Open || listing == Listing::Uhd {
        return normalize_catalog(&open_movies(), Provider::Open);
    }
    let url = list_url(provider, &listing, page)?;
    normalize_catalog(&get(&url, CATALOG_TTL).await?, provider)
}

pub async fn search_all(keyword: String, page: u32) -> Result<Catalog, String> {
    let (keyword, year) = search_terms(&keyword);
    let (a, b) = futures_util::join!(
        catalog(Provider::PhimApi, Listing::Search(keyword.clone()), page),
        catalog(Provider::NguonC, Listing::Search(keyword), page),
    );
    let mut movies = Vec::new();
    let mut errors = Vec::new();
    let mut total_pages = 1;
    let mut total: u32 = 0;
    for result in [a, b] {
        match result {
            Ok(catalog) => {
                total_pages = total_pages.max(catalog.total_pages);
                total = total.saturating_add(catalog.total);
                if page <= catalog.total_pages {
                    movies.extend(catalog.movies);
                }
            }
            Err(error) => errors.push(error),
        }
    }
    let mut seen = std::collections::HashSet::new();
    movies.retain(|movie| {
        year.as_ref().is_none_or(|year| &movie.year == year) && seen.insert(movie.key())
    });
    if errors.len() == 2 {
        return Err("Không kết nối được các nguồn tìm kiếm. Hãy thử lại sau.".into());
    }
    Ok(Catalog {
        total: if year.is_some() || !errors.is_empty() {
            0
        } else {
            total
        },
        total_pages,
        page: page.max(1),
        movies,
        notices: errors
            .into_iter()
            .map(|error| format!("Một nguồn tìm kiếm chưa phản hồi: {error}"))
            .collect(),
    })
}

fn search_terms(keyword: &str) -> (String, Option<String>) {
    let words = keyword.split_whitespace().collect::<Vec<_>>();
    let year = words.last().map(|word| word.trim_matches(['(', ')']));
    if words.len() > 1
        && year.is_some_and(|word| {
            word.len() == 4
                && word
                    .parse::<u16>()
                    .is_ok_and(|year| (1900..=2100).contains(&year))
        })
    {
        (words[..words.len() - 1].join(" "), year.map(str::to_string))
    } else {
        (keyword.trim().to_string(), None)
    }
}

fn open_detail(slug: &str) -> Result<MovieDetail, String> {
    let movies = open_movies();
    let movie = movies["items"]
        .as_array()
        .and_then(|items| items.iter().find(|item| item["slug"] == slug))
        .ok_or("Không tìm thấy phim trong danh sách phim mở.")?;
    normalize_detail(&json!({ "movie": movie }), Provider::Open)
}

pub async fn detail(provider: Provider, slug: String) -> Result<MovieDetail, String> {
    let base = match provider {
        Provider::PhimApi => "https://phimapi.com/phim/",
        Provider::NguonC => "https://phim.nguonc.com/api/film/",
        Provider::Open => return open_detail(&slug),
    };
    let mut url = url::Url::parse(base).unwrap();
    url.path_segments_mut().unwrap().pop_if_empty().push(&slug);
    let value = match get(url.as_str(), 120).await {
        Ok(value) => value,
        Err(error) => cached_value(cache_stale(url.as_str()).await).ok_or(error)?,
    };
    normalize_detail(&value, provider)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn search_separates_release_year_without_erasing_number_titles() {
        assert_eq!(
            search_terms("proxies 2026"),
            ("proxies".into(), Some("2026".into()))
        );
        assert_eq!(
            search_terms("Proxies (2026)"),
            ("Proxies".into(), Some("2026".into()))
        );
        assert_eq!(search_terms("1917"), ("1917".into(), None));
    }
    #[test]
    fn open_movies_are_listed_and_playable() {
        let catalog = normalize_catalog(&open_movies(), Provider::Open).unwrap();
        assert_eq!(catalog.movies.len() as u32, catalog.total);
        for movie in catalog.movies {
            assert_eq!(Provider::parse(movie.provider.key()), Some(Provider::Open));
            let detail = open_detail(&movie.slug).unwrap();
            assert!(detail.servers[0].episodes[0].hls.is_some());
            assert!(detail.overview.contains("CC BY 3.0"));
        }
        assert!(open_detail("khong-co").is_err());
    }
    #[test]
    fn search_is_encoded_and_pagination_is_bounded() {
        let url = list_url(
            Provider::PhimApi,
            &Listing::Search("Conan & page=99".into()),
            0,
        )
        .unwrap();
        let url = url::Url::parse(&url).unwrap();
        assert_eq!(
            url.query_pairs().find(|(k, _)| k == "keyword").unwrap().1,
            "Conan & page=99"
        );
        assert_eq!(url.query_pairs().find(|(k, _)| k == "page").unwrap().1, "1");
        assert!(list_url(Provider::NguonC, &Listing::Genre("hanh-dong".into()), 1).is_err());
    }
}
