// Loaded on demand for direct video playback.
let player, video, playerGeneration = 0, playerCleanup;
let playerDisposal = Promise.resolve();
const playerScripts = {};
let subtitleObjectUrl;
let currentTextTrack;
function message(text, isError = false) {
  const element = document.getElementById('player-status');
  if (!element) return;
  (element.querySelector('[data-player-status-text]') || element).textContent = text;
  element.hidden = !text;
  element.dataset.error = String(isError);
  const retry = document.getElementById('retry-player');
  if (retry) retry.hidden = !isError;
}

const MEDIA_SETTINGS_KEY = 'filmrathay.player.v1';
const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
export function normalizeMediaSettings(value) {
  const settings = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  return {
    volume: Number.isFinite(settings.volume) && settings.volume >= 0 && settings.volume <= 1 ? settings.volume : 1,
    muted: settings.muted === true,
    rate: PLAYBACK_RATES.includes(settings.rate) ? settings.rate : 1,
  };
}
function mediaSettings() {
  try { return normalizeMediaSettings(JSON.parse(localStorage.getItem(MEDIA_SETTINGS_KEY))); }
  catch { return normalizeMediaSettings(); }
}
// Mỗi bản Shaka chỉ chứa một giao thức, nhẹ hơn bản đầy đủ khoảng 40%.
const SHAKA_FILES = { hls: 'assets/shaka-player.hls.js', dash: 'assets/shaka-player.dash.js' };
function loadShaka(protocol) {
  playerScripts[protocol] ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL(SHAKA_FILES[protocol], document.baseURI).href;
    script.async = true;
    script.onload = () => { const shaka = window.shaka; shaka.polyfill.installAll(); resolve(shaka); };
    script.onerror = () => { playerScripts[protocol] = undefined; script.remove(); reject(new Error('Không tải được video player.')); };
    document.head.append(script);
  });
  return playerScripts[protocol];
}
const nativeHls = element => Boolean(element.canPlayType('application/vnd.apple.mpegurl') && (/Apple/.test(navigator.vendor) || !window.MediaSource));
export function warmPlayer(provider) {
  const protocol = { phimapi: 'hls', open: 'dash' }[provider];
  if (!protocol || (protocol === 'hls' && nativeHls(document.createElement('video')))) return;
  void loadShaka(protocol).catch(() => {});
}
const QUALITY_TIERS = [[2160, '4K'], [1440, '2K'], [1080, '1080p'], [720, '720p'], [480, '480p'], [360, '360p']];
export function qualityLabel(width, height) {
  // Phim màn ảnh rộng bị cắt chiều cao (3840×1600 vẫn là 4K) nên phải xét cả chiều rộng.
  const lines = Math.max(height || 0, (width || 0) * 9 / 16);
  return QUALITY_TIERS.find(([tier]) => lines >= tier * 0.9)?.[1] || `${height}p`;
}
const byQualityDesc = (a, b) => (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0) || (b.bandwidth || 0) - (a.bandwidth || 0);
export function bestVariantTrack(tracks, height) {
  const language = tracks.find(track => track.active)?.language;
  const sameLanguage = tracks.filter(track => track.language === language);
  return (sameLanguage.length ? sameLanguage : tracks)
    .filter(track => !height || track.height === height)
    .sort(byQualityDesc)[0];
}
const STALL_WINDOW = 120000, MAX_STALLS = 3, LONG_STALL = 10000;
export function recordStall(stalls, now) {
  const recent = [...stalls.filter(time => now - time < STALL_WINDOW), now];
  return { stalls: recent, downgrade: recent.length >= MAX_STALLS };
}
export function lowerVariantTrack(tracks) {
  const active = tracks.find(track => track.active);
  return active && tracks.filter(track => track.language === active.language && track.height < active.height).sort(byQualityDesc)[0];
}
export function hlsVariantUrls(manifest, baseUrl) {
  const lines = String(manifest).split(/\r?\n/);
  const variants = [];
  for (let index = 0; index < lines.length; index += 1) {
    const info = lines[index].trim();
    if (!info.startsWith('#EXT-X-STREAM-INF')) continue;
    for (let next = index + 1; next < lines.length; next += 1) {
      const value = lines[next].trim();
      if (!value) continue;
      if (value.startsWith('#')) break;
      const [, width, height] = info.match(/[:,]RESOLUTION=(\d+)x(\d+)/) || [];
      const bandwidth = info.match(/[:,]BANDWIDTH=(\d+)/)?.[1];
      try { variants.push({ url: new URL(value, baseUrl).href, width: Number(width), height: Number(height), bandwidth: Number(bandwidth) }); } catch { /* Bỏ qua URL hỏng. */ }
      break;
    }
  }
  return [...new Set(variants.sort(byQualityDesc).map(variant => variant.url))];
}
async function loadHlsWithVariantFallback(localPlayer, url, isCurrent) {
  try {
    await localPlayer.load(url);
  } catch (error) {
    if (!isCurrent() || error?.code !== 4032) throw error;
    const response = await fetch(url, { credentials: 'omit' });
    if (!response.ok) throw error;
    const variants = hlsVariantUrls(await response.text(), url).filter(variant => variant !== url);
    for (const variant of variants) {
      if (!isCurrent()) throw error;
      message('Đang thử biến thể HLS tương thích…');
      await localPlayer.unload();
      try { await localPlayer.load(variant); return; }
      catch (variantError) { if (variantError?.code !== 4032) throw variantError; }
    }
    throw error;
  }
}
function playerErrorMessage(error) {
  if (!navigator.onLine) return 'Mất kết nối mạng. Kiểm tra Internet rồi thử lại video.';
  if (error?.message === 'Video timeout') return 'Nguồn phản hồi quá lâu. Thử lại video hoặc chọn server khác.';
  if (error?.code === 3 || error?.code === 4) return 'Trình duyệt không giải mã được video này. Thử player nhúng hoặc server khác.';
  if (error?.code === 4032) return 'Nguồn HLS dùng codec/playlist chưa tương thích với trình duyệt. Hãy thử player nhúng hoặc server khác.';
  if (error?.code === 2 || (error?.code >= 1000 && error?.code < 2000)) return 'Không tải được dữ liệu video từ nguồn. Hãy thử player nhúng hoặc server khác.';
  return 'Nguồn phát bị lỗi hoặc chặn CORS. Hãy thử player nhúng hoặc server khác.';
}
export function disposePlayer() {
  ++playerGeneration;
  playerCleanup?.(); playerCleanup = undefined;
  const previous = player; player = undefined;
  if (previous) {
    const disposal = previous.destroy().catch(() => console.warn('Không dọn được player cũ.'));
    playerDisposal = Promise.all([playerDisposal, disposal]);
  }
  if (video) { video.pause(); video.removeAttribute('src'); video.load(); video = undefined; }
  if (subtitleObjectUrl) { URL.revokeObjectURL(subtitleObjectUrl); subtitleObjectUrl = undefined; }
  currentTextTrack = undefined;
}
export async function mountPlayer(id, url, resume, onProgress, subtitlesJson, onError) {
  disposePlayer();
  const generation = playerGeneration;
  await playerDisposal;
  if (generation !== playerGeneration) return;
  const element = document.getElementById(id);
  if (!element) return;
  video = element;
  const settings = mediaSettings();
  element.volume = settings.volume;
  element.muted = settings.muted;
  element.defaultPlaybackRate = settings.rate;
  element.playbackRate = settings.rate;
  message('Đang kết nối nguồn phát…');
  const cleanup = [];
  let autoPlayAttempted = false;
  let failed = false;
  let watchdog;
  let stallTimer, stalls = [], started = false, lastSeek = 0;
  let nextTimer;
  const nextPanel = document.getElementById('next-up');
  const cancelNext = () => { clearInterval(nextTimer); nextTimer = undefined; if (nextPanel) nextPanel.hidden = true; };
  const listen = (target, event, fn) => {
    const current = e => { if (generation === playerGeneration) fn(e); };
    target.addEventListener(event, current); cleanup.push(() => target.removeEventListener(event, current));
  };
  const fail = error => {
    if (failed || generation !== playerGeneration) return;
    failed = true; clearTimeout(watchdog); cancelNext();
    message(playerErrorMessage(error), true);
    if (typeof onError === 'function') onError();
  };
  const tryAutoPlay = async () => {
    if (autoPlayAttempted) return;
    autoPlayAttempted = true;
    try { await element.play(); }
    catch (error) {
      if (generation !== playerGeneration || error?.name === 'AbortError') return;
      element.muted = true;
      try { await element.play(); } catch { if (generation === playerGeneration) message('Nhấn phát để bắt đầu'); }
    }
  };
  let lastSaved = 0;
  const saveSettings = () => {
    try { localStorage.setItem(MEDIA_SETTINGS_KEY, JSON.stringify({volume:element.volume,muted:element.muted,rate:element.playbackRate})); }
    catch { /* Private mode or storage quota must not interrupt playback. */ }
  };
  const speed = document.getElementById('speed-select');
  if (speed) { speed.value = String(settings.rate); listen(speed, 'change', () => { const rate=Number(speed.value); if (PLAYBACK_RATES.includes(rate)) { element.defaultPlaybackRate=rate; element.playbackRate=rate; } }); }
  listen(element, 'volumechange', saveSettings);
  listen(element, 'ratechange', () => { if (speed) speed.value=String(element.playbackRate); saveSettings(); });
  const playNext = () => {
    const link = document.getElementById('next-episode');
    cancelNext();
    if (link && generation === playerGeneration) link.click();
  };
  for (const [id, handler] of [['cancel-next', cancelNext], ['play-next-now', playNext]]) {
    const button = document.getElementById(id); if (button) listen(button, 'click', handler);
  }
  const autoNext = document.getElementById('auto-next');
  if (autoNext) listen(autoNext, 'change', () => { if (!autoNext.checked) cancelNext(); });
  const retry = document.getElementById('retry-player');
  if (retry) listen(retry, 'click', () => {
    const position = Number.isFinite(element.currentTime) ? element.currentTime : resume;
    void mountPlayer(id, url, position, onProgress, subtitlesJson, onError);
  });
  listen(document, 'keydown', event => {
    if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || document.querySelector('dialog[open]')) return;
    const target = event.target;
    if (target?.isContentEditable || target?.closest?.('input,textarea,select,button,a,summary,[role="textbox"]')) return;
    const key = event.key.toLowerCase();
    if (![' ', 'k', 'j', 'l', 'arrowleft', 'arrowright', 'm', 'f'].includes(key)) return;
    if (event.repeat && [' ', 'k', 'm', 'f'].includes(key)) return;
    event.preventDefault();
    if (key===' ' || key==='k') {
      if (element.paused) { cancelNext(); element.play().catch(error => { if (generation===playerGeneration && error?.name!=='AbortError') message('Nhấn phát để bắt đầu'); }); }
      else element.pause();
    } else if (['j','l','arrowleft','arrowright'].includes(key)) {
      if (Number.isFinite(element.duration)) element.currentTime = Math.max(0, Math.min(element.duration, element.currentTime + (key==='j'?-10:key==='l'?10:key==='arrowleft'?-5:5)));
    } else if (key==='m') element.muted=!element.muted;
    else if (key==='f') {
      const frame = element.closest('.player-frame');
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      else frame?.requestFullscreen?.().catch(() => message('Thiết bị chưa cho phép toàn màn hình.'));
    }
  });
  const save = () => { if (Number.isFinite(element.duration) && element.duration > 0 && Number.isFinite(element.currentTime)) onProgress(element.currentTime, element.duration); };
  listen(element, 'timeupdate', () => { if (Date.now() - lastSaved >= 10000) { lastSaved = Date.now(); save(); } });
  listen(element, 'pause', save);
  listen(window, 'pagehide', save);
  const armWatchdog = () => { clearTimeout(watchdog); watchdog = setTimeout(() => fail(new Error('Video timeout')), 15000); };
  // Chỉ hạ khi người xem đang để mặc định; lựa chọn thủ công luôn được giữ.
  const downgrade = () => {
    clearTimeout(stallTimer); stalls = [];
    const quality = document.getElementById('quality-select');
    if (generation !== playerGeneration || !player || !quality || quality.value !== 'max' || quality.dataset.chosen) return;
    const lower = lowerVariantTrack(player.getVariantTracks());
    if (!lower) return;
    quality.value = 'auto';
    player.selectVariantTrack(lower);
    player.configure({ abr: { enabled: true } });
    if (!started) armWatchdog();
    message('Mạng yếu, đang chuyển sang chất lượng tự động…');
  };
  const watchStall = () => { clearTimeout(stallTimer); stallTimer = setTimeout(downgrade, LONG_STALL); };
  listen(element, 'seeking', () => { lastSeek = Date.now(); });
  listen(element, 'playing', () => { started = true; clearTimeout(stallTimer); cancelNext(); message(''); });
  listen(element, 'waiting', () => {
    message('Đang tải video…');
    watchStall();
    if (!started || element.seeking || Date.now() - lastSeek < 2000) return;
    const result = recordStall(stalls, Date.now());
    stalls = result.stalls;
    if (result.downgrade) downgrade();
  });
  listen(element, 'canplay', () => { clearTimeout(watchdog); message(''); });
  listen(element, 'loadedmetadata', () => { if (resume > 5 && Number.isFinite(element.duration) && resume < element.duration - 10) element.currentTime = resume; });
  listen(element, 'canplay', tryAutoPlay);
  listen(element, 'ended', () => {
    save(); cancelNext();
    const link = document.getElementById('next-episode');
    if (!link || !autoNext?.checked || !nextPanel) return;
    let seconds = 5;
    const counter = document.getElementById('next-up-seconds');
    if (counter) counter.textContent=String(seconds);
    nextPanel.hidden=false;
    nextTimer=setInterval(() => {
      if (generation!==playerGeneration || !autoNext.checked || !link.isConnected) { cancelNext(); return; }
      if (document.hidden || document.querySelector('dialog[open]')) return;
      seconds-=1;
      if (counter) counter.textContent=String(seconds);
      if (seconds<=0) playNext();
    },1000);
  });
  listen(element, 'error', () => fail(element.error));
  armWatchdog();
  playerCleanup = () => { clearTimeout(watchdog); clearTimeout(stallTimer); cancelNext(); save(); cleanup.forEach(fn => fn()); };
  try {
    const isHls = /\.m3u8(?:[?#]|$)/i.test(url);
    const isDash = /\.mpd(?:[?#]|$)/i.test(url);
    if ((isHls && !nativeHls(element)) || isDash) {
      const shaka = await loadShaka(isDash ? 'dash' : 'hls');
      if (generation !== playerGeneration) return;
      if (!shaka.Player.isBrowserSupported()) throw new Error('Thiết bị chưa hỗ trợ player này. Hãy thử player nhúng.');
      const localPlayer = new shaka.Player();
      player = localPlayer;
      await localPlayer.attach(element);
      if (generation !== playerGeneration) return;
      // Ước lượng băng thông rất cao để Shaka tải bản nét nhất ngay từ segment đầu tiên.
      localPlayer.configure({ streaming: { bufferingGoal: 40, rebufferingGoal: 2 }, abr: { enabled: false, useNetworkInformation: false, defaultBandwidthEstimate: 1e9 } });
      let loaded = false;
      listen(localPlayer, 'error', event => { if (loaded && event.detail?.severity === 2) fail(event.detail); });
      await loadHlsWithVariantFallback(localPlayer, url, () => generation === playerGeneration);
      if (generation !== playerGeneration) return;
      loaded = true;
      populateTracks(localPlayer, listen);
      if (element.readyState < 3) watchStall();
      await tryAutoPlay();
      const subtitles = JSON.parse(subtitlesJson);
      for (const track of subtitles.slice(0, 8)) {
        if (generation !== playerGeneration) return;
        try { await localPlayer.addTextTrackAsync(track.url, track.language || 'vi', 'subtitles', 'text/vtt', undefined, track.name || 'Phụ đề'); }
        catch { /* A failed optional track must not stop video. */ }
      }
      if (generation === playerGeneration) populateTracks(localPlayer, listen);
    } else {
      element.autoplay = true;
      element.src = url;
      const quality = document.getElementById('quality-select');
      if (quality) { quality.replaceChildren(new Option('Tự động / gốc', 'auto')); quality.disabled = true; }
      const audio = document.getElementById('audio-select');
      if (audio) { audio.replaceChildren(new Option('Âm thanh gốc', '')); audio.disabled = true; }
    }
    if (generation === playerGeneration && element.readyState < 2) message('Đang tải video…');
  } catch (error) {
    fail(error);
  }
}
function populateTracks(localPlayer, listen) {
  const quality = document.getElementById('quality-select');
  const applyQuality = clearBuffer => {
    const auto = quality?.value === 'auto';
    localPlayer.configure({ abr: { enabled: auto } });
    if (auto) return;
    const track = bestVariantTrack(localPlayer.getVariantTracks(), Number(quality?.value) || undefined);
    if (track && !track.active) localPlayer.selectVariantTrack(track, clearBuffer);
  };
  if (quality) {
    const sorted = localPlayer.getVariantTracks().filter(t => t.height).sort(byQualityDesc);
    const labels = sorted.map(t => qualityLabel(t.width, t.height));
    const tracks = sorted.filter((_, index) => labels.indexOf(labels[index]) === index);
    const selected = quality.value;
    quality.replaceChildren(
      new Option(tracks.length ? `Cao nhất (${qualityLabel(tracks[0].width, tracks[0].height)})` : 'Cao nhất / gốc', 'max'),
      new Option('Tự động theo mạng', 'auto'),
      ...tracks.map(t => new Option(qualityLabel(t.width, t.height), String(t.height))));
    // Danh sách được dựng lại sau khi nạp phụ đề; giữ lựa chọn người xem vừa đổi.
    quality.value = [...quality.options].some(option => option.value === selected) ? selected : 'max';
    quality.disabled = tracks.length < 2;
    quality.onchange = () => { quality.dataset.chosen = 'true'; applyQuality(true); };
  }
  applyQuality(false);
  const audio = document.getElementById('audio-select');
  if (audio) {
    const languages = [...new Set(localPlayer.getVariantTracks().map(t => t.language).filter(Boolean))];
    audio.replaceChildren(...(languages.length ? languages.map(lang => new Option(lang === 'vi' ? 'Tiếng Việt' : lang === 'en' ? 'Tiếng Anh' : lang, lang)) : [new Option('Âm thanh gốc', '')]));
    audio.disabled = languages.length < 2;
    audio.onchange = () => { localPlayer.selectAudioLanguage(audio.value); applyQuality(true); };
  }
  const captions = document.getElementById('caption-select');
  if (captions) {
    const tracks = localPlayer.getTextTracks();
    captions.replaceChildren(new Option('Tắt phụ đề', ''), ...tracks.map(t => new Option(t.label || t.language || 'Phụ đề', String(t.id))));
    captions.disabled = !tracks.length;
    captions.onchange = () => { const track = tracks.find(t => String(t.id) === captions.value); localPlayer.setTextTrackVisibility(Boolean(track)); if (track) localPlayer.selectTextTrack(track); };
  }
}
export function srtToVtt(text) {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  if (/^WEBVTT(?:\s|$)/.test(clean)) return clean;
  return 'WEBVTT\n\n' + clean.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})(?=\s*-->)/g, '$1.$2').replace(/(-->\s*\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
}
export function chooseSubtitle() {
  if (!video) return;
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.srt,.vtt';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024 || !/\.(srt|vtt)$/i.test(file.name)) { message('Chọn tệp .srt/.vtt nhỏ hơn 2 MB.', true); return; }
    const target = video, generation = playerGeneration;
    try {
      const vtt = srtToVtt(await file.text());
      if (target !== video || generation !== playerGeneration) return;
      if (subtitleObjectUrl) URL.revokeObjectURL(subtitleObjectUrl);
      subtitleObjectUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
      if (currentTextTrack) currentTextTrack.remove();
      const track = document.createElement('track'); track.kind = 'subtitles'; track.label = file.name; track.srclang = 'vi'; track.src = subtitleObjectUrl; track.default = true;
      target.append(track); currentTextTrack = track;
      track.addEventListener('load', () => { for (const item of target.textTracks) item.mode = item.label === file.name ? 'showing' : 'disabled'; });
      message('Đã mở phụ đề trên thiết bị.');
      setTimeout(() => { if (generation === playerGeneration) message(''); }, 2500);
    } catch { message('Không đọc được tệp phụ đề.', true); }
  };
  input.click();
}

