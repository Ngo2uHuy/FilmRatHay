// Browser/media APIs only. Catalog, routing and application state live in Rust.
let dbPromise;
const activeChats = new Map();
export async function mountChat(id, room) {
  const element = document.getElementById(id);
  if (!element) return;
  const existing=activeChats.get(id);
  if(existing?.element===element && existing.room===room)return;
  try {
    const module = await import(new URL('assets/chat.js', document.baseURI).href);
    if (!element.isConnected) return;
    const current=activeChats.get(id);
    if(current?.element===element && current.room===room)return;
    current?.dispose();
    activeChats.set(id, {element,room,dispose:module.startChat(element, room)});
  } catch {
    const status = element.querySelector('[data-chat-status]');
    if (status) status.textContent = 'Chat chưa kết nối';
  }
}
export function disposeChat(id) {
  const current=activeChats.get(id);
  if(!current)return;
  queueMicrotask(()=>{
    if(activeChats.get(id)===current && (!current.element.isConnected || current.element.id!==id)){
      current.dispose();activeChats.delete(id);
    }
  });
}
const memory = new Map();
const MAX_CACHE = 40;
const CACHE_READY = 'filmrathay.cache.ready.v1';
function database() {
  if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open('filmrathay-cache-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('responses', { keyPath: 'key' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Cache blocked'));
  });
  return dbPromise;
}
export async function cacheGet(key) {
  let entry = memory.get(key);
  if (!entry) {
    // A fresh visitor cannot have an IndexedDB hit. Start the API request immediately.
    try { if (localStorage.getItem(CACHE_READY) !== '1') return null; } catch { return null; }
    const db = await database();
    entry = await new Promise((resolve, reject) => {
      const request = db.transaction('responses').objectStore('responses').get(key);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  if (!entry || entry.expires <= Date.now()) return null;
  memory.delete(key); memory.set(key, entry);
  while (memory.size > MAX_CACHE) memory.delete(memory.keys().next().value);
  return entry.value;
}
export async function cachePut(key, value, ttl) {
  if (value.length > 750000) return;
  const entry = { key, value, expires: Date.now() + ttl * 1000 };
  memory.delete(key); memory.set(key, entry);
  while (memory.size > MAX_CACHE) memory.delete(memory.keys().next().value);
  const db = await database();
  await new Promise((resolve, reject) => {
    const transaction = db.transaction('responses', 'readwrite');
    const store = transaction.objectStore('responses');
    store.put(entry);
    const all = store.getAll();
    all.onsuccess = () => {
      const items = all.result.sort((a, b) => b.expires - a.expires);
      for (const item of items.slice(MAX_CACHE)) store.delete(item.key);
      for (const item of items.slice(0, MAX_CACHE)) if (item.expires < Date.now()) store.delete(item.key);
    };
    transaction.oncomplete = () => { try { localStorage.setItem(CACHE_READY, '1'); } catch {} resolve(); };
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
export async function clearApiCache() {
  memory.clear();
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('responses', 'readwrite');
    tx.objectStore('responses').clear();
    tx.oncomplete = () => { try { localStorage.removeItem(CACHE_READY); } catch {} resolve(); }; tx.onerror = () => reject(tx.error);
  });
}
export async function cacheDelete(key) {
  memory.delete(key);
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('responses', 'readwrite');
    tx.objectStore('responses').delete(key);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
export function kickoffLabel(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds <= 0) return 'Chờ cập nhật giờ';
  return new Intl.DateTimeFormat('vi-VN', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(milliseconds);
}

let playerModule, playerImport, playerMount = 0;
function loadPlayer() {
  if (!playerImport) playerImport = import(new URL('assets/player.js', document.baseURI).href).then(module => (playerModule = module)).catch(error => { playerImport = undefined; throw error; });
  return playerImport;
}
export function preparePlayer() { void loadPlayer().catch(() => {}); }
export async function mountPlayer(...args) {
  const mount = ++playerMount;
  try {
    const module = await loadPlayer();
    if (mount !== playerMount) return;
    return await module.mountPlayer(...args);
  } catch (error) {
    if (mount !== playerMount) return;
    const status=document.getElementById('player-status');
    if(status){const label=status.querySelector('[data-player-status-text]')||status;label.textContent='Không tải được trình phát. Kiểm tra mạng rồi tải lại trang.';status.hidden=false;status.dataset.error='true';}
    if(typeof args[5]==='function')args[5]();
    throw error;
  }
}
export function disposePlayer() { ++playerMount; playerModule?.disposePlayer(); }
export function chooseSubtitle() { playerModule?.chooseSubtitle(); }

let clientGuardInstalled = false;
export function installClientGuard() {
  if (clientGuardInstalled) return;
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return;
  clientGuardInstalled = true;
  document.addEventListener('contextmenu', event => event.preventDefault());
  document.addEventListener('keydown', event => {
    const key = event.key.toUpperCase();
    if (event.key === 'F12' || (event.ctrlKey && event.shiftKey && ['I', 'J', 'C'].includes(key)) || (event.ctrlKey && key === 'U')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
}
let portraitModule;
export function observePortrait(element, name) {
  void (portraitModule ??= import(new URL('assets/portraits.js', document.baseURI).href)).then(module => { if (element.isConnected) module.observePortrait(element, name); }).catch(() => { portraitModule = undefined; });
}
export function disposePortrait(element) { void portraitModule?.then(module => module.disposePortrait(element)); }

let preferences = { sound: false, music: false, effects: true };
let audioContext, musicNodes = [], watching = false;
function context() { audioContext ??= new (window.AudioContext || window.webkitAudioContext)(); return audioContext; }
function stopMusic() { musicNodes.forEach(node => { try { node.stop?.(); node.disconnect(); } catch {} }); musicNodes = []; }
function updateMusic() {
  stopMusic();
  if (!preferences.music || watching || document.hidden || !audioContext || audioContext.state !== 'running') return;
  const ctx = audioContext;
  // Two quiet oscillators, no downloads, timers, or animation loops.
  for (const frequency of [130.8128, 195.9977]) {
    const oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.type = 'sine'; oscillator.frequency.value = frequency; gain.gain.setValueAtTime(0, ctx.currentTime); gain.gain.linearRampToValueAtTime(0.012, ctx.currentTime + 1.5);
    oscillator.connect(gain).connect(ctx.destination); oscillator.start(); musicNodes.push(oscillator, gain);
  }
}
export function applyPreferences(sound, music, effects) {
  const musicChanged = preferences.music !== music;
  preferences = { sound, music, effects };
  document.documentElement.dataset.effects = String(effects);
  if (musicChanged) {
    if (music && (audioContext?.state === 'running' || navigator.userActivation?.isActive)) { try { context().resume().then(updateMusic).catch(() => {}); } catch {} }
    else stopMusic();
  }
}
export function setWatching(value) { watching = value; updateMusic(); }
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', updateMusic);
  document.addEventListener('pointerdown', event => {
    if (preferences.music && !watching && (!audioContext || audioContext.state !== 'running')) { try { context().resume().then(updateMusic).catch(() => {}); } catch {} }
    if (!preferences.sound || watching || !event.target.closest('button,a')) return;
    try {
      const ctx = context(); ctx.resume().catch(() => {});
      const oscillator = ctx.createOscillator(), gain = ctx.createGain();
      oscillator.frequency.setValueAtTime(640, ctx.currentTime); oscillator.frequency.exponentialRampToValueAtTime(420, ctx.currentTime + 0.045);
      gain.gain.setValueAtTime(0.018, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.045);
      oscillator.connect(gain).connect(ctx.destination); oscillator.start(); oscillator.stop(ctx.currentTime + 0.05);
      oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
    } catch {}
  }, { passive: true });
  document.addEventListener('keydown', event => {
    const editable = /INPUT|TEXTAREA|SELECT/.test(event.target.tagName) || event.target.isContentEditable;
    if (event.key === '/' && !editable) { const search = document.getElementById('site-search'); if (search) { event.preventDefault(); search.focus(); } }
  });
}
