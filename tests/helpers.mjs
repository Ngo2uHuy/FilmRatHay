import { readFileSync, readdirSync } from 'node:fs';
const mediaDirectory = new URL('./fixtures/playback/',import.meta.url);
const mediaFiles = new Map(readdirSync(mediaDirectory).filter(name => /\.(mp4|webm|mpd|m4s|m3u8|ts)$/.test(name)).map(name=>[name,readFileSync(new URL(name,mediaDirectory))]));
const imageHost = 'https://images.film.test';
const movies = Array.from({ length: 12 }, (_, index) => ({
  slug: `cau-chuyen-${index + 1}`, name: index === 0 ? 'Những Ngày Rực Rỡ' : `Câu Chuyện Thứ ${index + 1}`,
  origin_name: index === 0 ? 'The Golden Days' : `A Story to Remember ${index + 1}`, year: 2026 - index % 4,
  poster_url: `${imageHost}/poster-${index}.svg`, thumb_url: `${imageHost}/backdrop-${index}.svg`,
  episode_current: index % 2 ? 'Tập 12' : 'Full', lang: 'Vietsub', quality: 'FHD',
}));
function detail(movie = movies[0]) {
  return { status: true, movie: { ...movie, type: 'series', time: '45 phút/tập', content: '<p>Một hành trình tìm lại những điều nhỏ bé trong cuộc sống. Những con người xa lạ gặp nhau giữa thành phố và cùng viết nên một câu chuyện mới.</p>', director: ['Đạo diễn mẫu'], actor: ['Minh An', 'Thu Hạ', 'Quang Duy'], category: [{ name: 'Tình cảm', slug: 'tinh-cam' }], country: [{ name: 'Việt Nam', slug: 'viet-nam' }] }, episodes: [{ server_name: 'Vietsub', server_data: [{ name: '1', link_m3u8: 'https://media.film.test/sample.mp4', link_embed: 'https://embed.film.test/1' }, { name: '2', link_m3u8: 'https://media.film.test/sample.mp4', link_embed: 'https://embed.film.test/2' }] }] };
}
const poster = index => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1200" viewBox="0 0 800 1200"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${['#6c4c38','#3c5b64','#62435a','#4a4a6e'][index%4]}"/><stop offset="1" stop-color="#171820"/></linearGradient></defs><path fill="url(#g)" d="M0 0h800v1200H0z"/><circle cx="550" cy="400" r="260" fill="#f4b164" opacity=".12"/><path d="M0 900 400 300l400 600v300H0" fill="#12141b" opacity=".5"/><text x="70" y="1000" fill="#eee5d7" font-size="60" font-family="sans-serif">CINEMA ${index+1}</text></svg>`;

async function setup(page, { fail = false, playback = 'mp4', chatBus = new Set(), realRelay = false } = {}) {
  if(!realRelay){
    await page.route('**/assets/mqtt.min*.js',route=>route.fulfill({contentType:'application/javascript',body:readFileSync(new URL('./fixtures/mqtt-client.js',import.meta.url))}));
    await page.routeWebSocket('wss://relay.film.test/**',socket=>{chatBus.add(socket);socket.onClose(()=>chatBus.delete(socket));socket.onMessage(payload=>{for(const peer of chatBus)if(peer.url()===socket.url())peer.send(payload);});});
  }
  await page.route('https://www.thesportsdb.com/**', route => {
    const url = new URL(route.request().url());
    const vietnam = url.searchParams.get('id') === '4803' || url.searchParams.get('id') === '1002';
    const event = { idEvent: vietnam ? '1002' : '1001', strLeague: vietnam ? 'Vietnamese V.League 1' : 'English Premier League', strHomeTeam: vietnam ? 'Công An Hà Nội' : 'Manchester United', strAwayTeam: vietnam ? 'Đà Nẵng' : 'Chelsea', strTimestamp: '2030-01-01T18:00:00', strStatus: 'NS', strVenue: vietnam ? 'Hàng Đẫy' : 'Old Trafford' };
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ events: [event] }) });
  });
  await page.route('https://api.ppv.st/**', route => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ success: true, streams: [{ category: 'American Football', streams: [{ id: 1, name: 'An NFL game', iframe: 'https://embed.film.test/nfl' }] }, { category: 'Football', streams: [{ id: 2, name: 'Manchester United vs. Chelsea', tag: 'Premier League', starts_at: 1893520800, ends_at: 1893531600, iframe: 'https://embed.film.test/epl-hd', source_tag: 'HD', substreams: [{ source_tag: 'SD', iframe: 'https://embed.film.test/epl-sd' }] }, { id: 3, name: 'Cong An Ha Noi vs Da Nang', tag: 'V.League', starts_at: 1893520800, ends_at: 1893531600, iframe: 'https://embed.film.test/vleague', source_tag: 'HD' }] }] }) }));
  await page.route('https://strmfree.pk/api/**', route => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"count":0,"streams":[]}' }));
  await page.route('https://rockyvideo.st/api/**', route => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":true,"events":[]}' }));
  await page.route('https://media.film.test/**', route => {
    const name = new URL(route.request().url()).pathname.split('/').pop();
    if (!mediaFiles.has(name)) return route.abort();
    const contentType = name.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : name.endsWith('.mpd') ? 'application/dash+xml' : name.endsWith('.webm') ? 'video/webm' : name.endsWith('.ts') ? 'video/mp2t' : 'video/mp4';
    const body = mediaFiles.get(name);
    const headers = { 'access-control-allow-origin': '*', 'accept-ranges': 'bytes' };
    const range = route.request().headers().range?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
      const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
      if (start >= body.length) return route.fulfill({ status: 416, headers: { ...headers, 'content-range': `bytes */${body.length}` } });
      return route.fulfill({ status: 206, contentType, headers: { ...headers, 'content-range': `bytes ${start}-${end}/${body.length}` }, body: body.subarray(start, end + 1) });
    }
    return route.fulfill({ contentType, headers, body });
  });
  await page.route('https://images.film.test/**', route => route.fulfill({ contentType: 'image/svg+xml', body: poster(Number(route.request().url().match(/(\d+)/)?.[1] ?? 0)) }));
  await page.route('https://embed.film.test/**', route => route.fulfill({ contentType: 'text/html', body: '<html><body style="background:#111;color:white">Player của nguồn</body></html>' }));
  await page.route('https://phimapi.com/**', route => {
    if (fail) return route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
    const url = new URL(route.request().url());
    if(url.pathname.includes('//'))return route.fulfill({status:404,body:'{}'});
    let body;
    if (url.pathname.startsWith('/phim/')) { body = detail(movies.find(m => url.pathname.endsWith(m.slug)) ?? { ...movies[0], slug: url.pathname.split("/").pop() }); if(playback === 'hls') body.episodes[0].server_data[0].link_m3u8 = 'https://media.film.test/stream.m3u8'; }
    else {
      const selected = url.searchParams.get('keyword') === 'khong-co' ? [] : movies;
      const pagination = { currentPage: Number(url.searchParams.get('page') || 1), totalPages: 3, totalItems: 36 };
      body = url.pathname.startsWith('/v1/') ? { status: 'success', data: { items: selected, params: { pagination } } } : { status: true, items: selected, pagination };
    }
    return route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  });
  await page.route('https://phim.nguonc.com/**', route => route.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ status: 'success', items: new URL(route.request().url()).searchParams.get('keyword') === 'khong-co' ? [] : [{ ...movies[0], original_name: 'Other Provider', language: 'Thuyết minh', current_episode: 'Full' }], paginate: { current_page: 1, total_page: 1, total_items: 1 } }) }));
}


export { setup, movies };
