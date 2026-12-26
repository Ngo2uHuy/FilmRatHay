use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use url::Url;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub enum Provider {
    #[default]
    PhimApi,
    NguonC,
    Open,
}

impl Provider {
    pub fn key(self) -> &'static str {
        match self {
            Self::PhimApi => "phimapi",
            Self::NguonC => "nguonc",
            Self::Open => "open",
        }
    }
    pub fn label(self) -> &'static str {
        match self {
            Self::PhimApi => "PhimAPI",
            Self::NguonC => "NguonC",
            Self::Open => "Phim mở",
        }
    }
    pub fn parse(value: &str) -> Option<Self> {
        match value {
            "phimapi" => Some(Self::PhimApi),
            "nguonc" => Some(Self::NguonC),
            "open" => Some(Self::Open),
            _ => None,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Movie {
    pub provider: Provider,
    pub slug: String,
    pub title: String,
    pub original_title: String,
    pub poster: String,
    pub backdrop: String,
    pub year: String,
    pub quality: String,
    pub language: String,
    pub episode_label: String,
    pub kind: String,
}

impl Movie {
    pub fn key(&self) -> String {
        format!("{}:{}", self.provider.key(), self.slug)
    }
    pub fn href(&self) -> String {
        format!("/movie/{}/{}", self.provider.key(), self.slug)
    }
    pub fn watch_href(&self, server: usize, episode: usize) -> String {
        format!(
            "/watch/{}/{}?server={server}&episode={episode}",
            self.provider.key(),
            self.slug
        )
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Tag {
    pub name: String,
    pub slug: String,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Episode {
    pub name: String,
    pub hls: Option<String>,
    pub embed: Option<String>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Server {
    pub name: String,
    pub episodes: Vec<Episode>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct Subtitle {
    pub name: String,
    pub language: String,
    pub url: String,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
pub struct MovieDetail {
    pub movie: Movie,
    pub overview: String,
    pub duration: String,
    pub director: Vec<String>,
    pub casts: Vec<String>,
    pub genres: Vec<Tag>,
    pub countries: Vec<Tag>,
    pub servers: Vec<Server>,
    pub subtitles: Vec<Subtitle>,
    #[serde(default)]
    pub trailer: Option<String>,
    #[serde(default)]
    pub coming_soon: bool,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Catalog {
    pub movies: Vec<Movie>,
    pub page: u32,
    pub total_pages: u32,
    pub total: u32,
    #[serde(default)]
    pub notices: Vec<String>,
}

pub fn text(value: &Value, field: &str) -> String {
    match &value[field] {
        Value::String(s) => s.trim().to_string(),
        Value::Number(n) => n.to_string(),
        _ => String::new(),
    }
}

pub fn safe_url(value: &str) -> Option<String> {
    let url = Url::parse(value.trim()).ok()?;
    (url.scheme() == "https"
        && url.host_str().is_some()
        && url.username().is_empty()
        && url.password().is_none())
    .then(|| url.to_string())
}

pub fn trailer_embed(value: &str) -> Option<String> {
    let url = Url::parse(&safe_url(value)?).ok()?;
    if url.port_or_known_default() != Some(443) {
        return None;
    }
    let host = url.host_str()?;
    if [
        "youtube.com",
        "www.youtube.com",
        "m.youtube.com",
        "youtu.be",
        "www.youtube-nocookie.com",
    ]
    .contains(&host)
    {
        let id = if host == "youtu.be" {
            url.path().trim_matches('/').to_string()
        } else if url.path() == "/watch" {
            url.query_pairs().find(|(key, _)| key == "v")?.1.to_string()
        } else {
            url.path()
                .strip_prefix("/embed/")
                .or_else(|| url.path().strip_prefix("/shorts/"))?
                .trim_matches('/')
                .to_string()
        };
        if id.len() != 11
            || !id
                .bytes()
                .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
        {
            return None;
        }
        return Some(format!(
            "https://www.youtube-nocookie.com/embed/{id}?autoplay=1&playsinline=1&rel=0"
        ));
    }
    if host == "vimeo.com" || host == "www.vimeo.com" || host == "player.vimeo.com" {
        let id = url
            .path()
            .trim_matches('/')
            .strip_prefix("video/")
            .unwrap_or(url.path().trim_matches('/'));
        if !id.is_empty() && id.len() <= 12 && id.bytes().all(|c| c.is_ascii_digit()) {
            return Some(format!("https://player.vimeo.com/video/{id}?autoplay=1"));
        }
    }
    None
}

fn image(value: &str, base: &str) -> String {
    safe_url(value)
        .or_else(|| {
            if value.is_empty() || value.contains("://") || value.starts_with("//") {
                return None;
            }
            let base = Url::parse(&format!("{}/", base.trim_end_matches('/'))).ok()?;
            safe_url(base.join(value.trim_start_matches('/')).ok()?.as_str())
        })
        .unwrap_or_else(|| "/assets/poster-placeholder.svg".into())
}

pub fn plain_text(value: &str) -> String {
    let mut result = String::with_capacity(value.len().min(6000));
    let mut in_tag = false;
    for c in value.chars().take(12000) {
        match c {
            '<' => {
                in_tag = true;
                result.push(' ');
            }
            '>' => in_tag = false,
            _ if !in_tag => result.push(c),
            _ => {}
        }
    }
    result
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn names(value: &Value) -> Vec<String> {
    if let Some(values) = value.as_array() {
        values
            .iter()
            .filter_map(Value::as_str)
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .take(20)
            .map(str::to_string)
            .collect()
    } else {
        value
            .as_str()
            .unwrap_or_default()
            .split(',')
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .take(20)
            .map(str::to_string)
            .collect()
    }
}

fn tags(value: &Value) -> Vec<Tag> {
    value
        .as_array()
        .map(|v| {
            v.iter()
                .take(30)
                .map(|item| Tag {
                    name: text(item, "name"),
                    slug: text(item, "slug"),
                })
                .filter(|t| !t.name.is_empty())
                .collect()
        })
        .unwrap_or_default()
}

fn valid_slug(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 250
        && value
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || c == b'-' || c == b'_')
}

fn normalize_movie(value: &Value, provider: Provider, image_base: &str) -> Option<Movie> {
    let slug = text(value, "slug");
    let title = text(value, "name");
    if !valid_slug(&slug) || title.is_empty() {
        return None;
    }
    let original_title = if provider == Provider::NguonC {
        text(value, "original_name")
    } else {
        text(value, "origin_name")
    };
    let year = text(value, "year");
    let episode_label = if provider == Provider::NguonC {
        text(value, "current_episode")
    } else {
        text(value, "episode_current")
    };
    let language = if provider == Provider::NguonC {
        text(value, "language")
    } else {
        text(value, "lang")
    };
    let kind = match text(value, "type").as_str() {
        "single" => "Phim lẻ",
        "series" => "Phim bộ",
        "hoathinh" => "Hoạt hình",
        "tvshows" => "TV Shows",
        _ => "Điện ảnh",
    }
    .into();
    Some(Movie {
        provider,
        slug,
        title: title.chars().take(250).collect(),
        original_title,
        poster: image(&text(value, "poster_url"), image_base),
        backdrop: image(&text(value, "thumb_url"), image_base),
        year,
        quality: text(value, "quality"),
        language,
        episode_label,
        kind,
    })
}

pub fn normalize_catalog(value: &Value, provider: Provider) -> Result<Catalog, String> {
    let items = value["items"]
        .as_array()
        .or_else(|| value["data"]["items"].as_array())
        .ok_or("Nguồn trả dữ liệu danh sách không hợp lệ.")?;
    let base = value["pathImage"]
        .as_str()
        .or_else(|| value["data"]["APP_DOMAIN_CDN_IMAGE"].as_str())
        .unwrap_or("https://phimimg.com");
    let mut seen = HashSet::new();
    let movies = items
        .iter()
        .filter_map(|item| normalize_movie(item, provider, base))
        .filter(|m| seen.insert(m.key()))
        .take(36)
        .collect();
    let pagination = if value["pagination"].is_object() {
        &value["pagination"]
    } else if value["paginate"].is_object() {
        &value["paginate"]
    } else {
        &value["data"]["params"]["pagination"]
    };
    let number = |a: &str, b: &str, default| {
        pagination[a]
            .as_u64()
            .or_else(|| pagination[b].as_u64())
            .unwrap_or(default)
            .min(u32::MAX as u64) as u32
    };
    Ok(Catalog {
        movies,
        page: number("currentPage", "current_page", 1).max(1),
        total_pages: number("totalPages", "total_page", 1).max(1),
        total: number("totalItems", "total_items", 0),
        notices: Vec::new(),
    })
}

pub fn normalize_detail(value: &Value, provider: Provider) -> Result<MovieDetail, String> {
    let raw = if value["movie"].is_object() {
        &value["movie"]
    } else {
        &value["data"]["item"]
    };
    let base = value["pathImage"]
        .as_str()
        .or_else(|| value["data"]["APP_DOMAIN_CDN_IMAGE"].as_str())
        .unwrap_or("https://phimimg.com");
    let movie = normalize_movie(raw, provider, base)
        .ok_or("Không tìm thấy phim hoặc dữ liệu phim không hợp lệ.")?;
    let raw_servers = value["episodes"]
        .as_array()
        .or_else(|| raw["episodes"].as_array());
    let servers = raw_servers
        .map(|servers| {
            servers
                .iter()
                .take(12)
                .map(|server| {
                    let episodes = server["server_data"]
                        .as_array()
                        .or_else(|| server["items"].as_array())
                        .map(|episodes| {
                            episodes
                                .iter()
                                .take(2000)
                                .map(|ep| Episode {
                                    name: text(ep, "name"),
                                    hls: safe_url(&text(ep, "link_m3u8")),
                                    embed: safe_url(&text(
                                        ep,
                                        if provider == Provider::NguonC {
                                            "embed"
                                        } else {
                                            "link_embed"
                                        },
                                    )),
                                })
                                .collect()
                        })
                        .unwrap_or_default();
                    Server {
                        name: text(server, "server_name"),
                        episodes,
                    }
                })
                .collect()
        })
        .unwrap_or_default();
    let subtitles = raw["subtitles"]
        .as_array()
        .map(|tracks| {
            tracks
                .iter()
                .filter_map(|track| {
                    Some(Subtitle {
                        name: text(track, "label"),
                        language: text(track, "lang"),
                        url: safe_url(&text(track, "url"))?,
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let overview = text(
        raw,
        if provider == Provider::NguonC {
            "description"
        } else {
            "content"
        },
    );
    Ok(MovieDetail {
        movie,
        overview: plain_text(&overview),
        duration: text(raw, "time"),
        director: names(&raw["director"]),
        casts: names(
            &raw[if provider == Provider::NguonC {
                "casts"
            } else {
                "actor"
            }],
        ),
        genres: tags(&raw["category"]),
        countries: tags(&raw["country"]),
        servers,
        subtitles,
        trailer: safe_url(&text(raw, "trailer_url")).or_else(|| safe_url(&text(raw, "trailer"))),
        coming_soon: text(raw, "status") == "trailer"
            || text(raw, "episode_current").eq_ignore_ascii_case("trailer"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn trailer_embed_accepts_only_supported_exact_https_hosts() {
        assert_eq!(
            trailer_embed("https://youtu.be/abcDEF12345"),
            Some(
                "https://www.youtube-nocookie.com/embed/abcDEF12345?autoplay=1&playsinline=1&rel=0"
                    .into()
            )
        );
        assert!(trailer_embed("https://www.youtube.com/watch?v=abcDEF12345").is_some());
        assert_eq!(
            trailer_embed("https://vimeo.com/12345678"),
            Some("https://player.vimeo.com/video/12345678?autoplay=1".into())
        );
        for value in [
            "javascript:alert(1)",
            "http://youtu.be/abcDEF12345",
            "https://youtube.com.evil.test/watch?v=abcDEF12345",
            "https://user@youtube.com/watch?v=abcDEF12345",
            "https://www.youtube.com/watch?v=invalid",
            "https://example.com/trailer",
        ] {
            assert!(trailer_embed(value).is_none());
        }
    }
    use serde_json::json;

    #[test]
    fn catalog_normalizes_both_schemas_and_deduplicates() {
        let film =
            json!({"slug":"conan-13","name":"Conan","poster_url":"upload/poster.jpg","year":2009});
        let page = normalize_catalog(&json!({"data":{"APP_DOMAIN_CDN_IMAGE":"https://img.example/","items":[film.clone(),film,{"slug":"../unsafe","name":"X"}],"params":{"pagination":{"currentPage":2,"totalPages":4,"totalItems":73}}}}), Provider::PhimApi).unwrap();
        assert_eq!(page.movies.len(), 1);
        assert_eq!(page.page, 2);
        assert_eq!(page.total, 73);
        assert_eq!(
            page.movies[0].poster,
            "https://img.example/upload/poster.jpg"
        );
        let page = normalize_catalog(&json!({"items":[{"slug":"test","name":"Phim","original_name":"Film","language":"Vietsub"}],"paginate":{"current_page":1,"total_page":6}}), Provider::NguonC).unwrap();
        assert_eq!(page.movies[0].original_title, "Film");
        assert_eq!(page.total_pages, 6);
    }

    #[test]
    fn detail_keeps_server_tracks_and_rejects_unsafe_urls() {
        let detail = normalize_detail(&json!({"movie":{"slug":"sample","name":"Mẫu","content":"<p>Xin &amp; chào</p>","actor":["A","B"]},"episodes":[{"server_name":"Vietsub","server_data":[{"name":"1","link_m3u8":"https://media.example/movie.m3u8","link_embed":"javascript:alert(1)"}]}]}), Provider::PhimApi).unwrap();
        assert_eq!(detail.overview, "Xin & chào");
        assert_eq!(detail.casts, ["A", "B"]);
        assert!(detail.servers[0].episodes[0].hls.is_some());
        assert!(detail.servers[0].episodes[0].embed.is_none());
        assert!(safe_url("https://user:secret@host.test/a").is_none());
        assert!(safe_url("http://host.test/a").is_none());
    }

    #[test]
    fn malformed_payload_is_an_error_and_empty_page_is_valid() {
        assert!(normalize_catalog(&json!({"error":"offline"}), Provider::PhimApi).is_err());
        assert!(normalize_detail(&json!({}), Provider::NguonC).is_err());
        assert!(
            normalize_catalog(&json!({"items":[]}), Provider::NguonC)
                .unwrap()
                .movies
                .is_empty()
        );
    }
}
