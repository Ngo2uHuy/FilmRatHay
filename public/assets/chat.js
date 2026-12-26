const EMOJI = ['😀','😄','😂','🥹','😍','😎','🤔','😮','😢','😅','👏','🙌','👍','👎','❤️','🔥','⚽','🎬','🍿','🏆','💯','✨','🤝','👋'];
function hash(value) { let result = 2166136261; for (const c of value) result = Math.imul(result ^ c.charCodeAt(0), 16777619); return (result >>> 0).toString(36); }
export function topicForRoom(room, host) { return `filmrathay/${hash(host)}/${hash(room)}/v1`; }
let mqttPromise;
function loadMqtt() {
  if (window.mqtt) return Promise.resolve();
  mqttPromise ??= new Promise((resolve, reject) => {
    const script=document.createElement('script');
    script.src=new URL('assets/mqtt.min.js',document.baseURI).href;script.async=true;
    script.onload=resolve;
    script.onerror=()=>{mqttPromise=undefined;script.remove();reject(new Error('Không tải được kết nối chat.'));};
    document.head.append(script);
  });
  return mqttPromise;
}
export function parseMessage(raw) {
  if (!raw || raw.v !== 1 || typeof raw.id !== 'string' || raw.id.length > 64 || typeof raw.client !== 'string' || raw.client.length > 64 || typeof raw.text !== 'string' || !raw.text.trim() || raw.text.length > 240 || typeof raw.name !== 'string' || raw.name.length > 20) return null;
  return { id: raw.id, client: raw.client, name: raw.name.trim() || 'Khách', text: raw.text.trim(), at: Number.isFinite(raw.at) && Math.abs(raw.at) < 8640000000000000 ? raw.at : Date.now() };
}

export function startChat(root, room) {
  const $ = selector => root.querySelector(selector);
  const list = $('[data-chat-messages]'), input = $('[data-chat-input]'), name = $('[data-chat-name]');
  const status = $('[data-chat-status]'), form = $('[data-chat-form]'), feedback = $('[data-chat-feedback]');
  const picker = $('[data-chat-picker]'), toggle = $('[data-chat-emoji-toggle]'), counter = $('[data-chat-counter]');
  list.querySelectorAll('.chat-message').forEach(item=>item.remove());
  if(!list.querySelector('[data-chat-empty]')){const empty=document.createElement('p');empty.className='chat-empty';empty.dataset.chatEmpty='';empty.textContent='Một lời chào nhỏ, một người bạn mới. 👋';list.append(empty);}
  picker.replaceChildren();input.value='';counter.textContent='0/240';
  const topic = topicForRoom(room, location.host);
  const broker = 'wss://broker.emqx.io:8084/mqtt';
  const client = crypto.randomUUID();
  name.value = `Khách ${client.slice(0, 4).toUpperCase()}`;
  const known = new Map(), queue = [];
  let clientConnection, subscribed = false, disposed = false, frame, lastSent = 0;
  const removers = [];
  function listen(target, event, fn) { target.addEventListener(event, fn); removers.push(() => target.removeEventListener(event, fn)); }
  function trim() {
    while (list.children.length > 1 && list.scrollHeight > list.clientHeight) { const first = list.firstElementChild; known.delete(first.dataset.id); first.remove(); }
  }
  function render(message, pending = false) {
    if (known.has(message.id)) { known.get(message.id).classList.remove('pending', 'failed'); return; }
    $('[data-chat-empty]')?.remove();
    const item = document.createElement('article');
    item.className = 'chat-message' + (message.client === client ? ' own' : '') + (pending ? ' pending' : '');
    item.dataset.id = message.id;
    const heading = document.createElement('div'), author = document.createElement('strong'), time = document.createElement('time'), body = document.createElement('p');
    author.textContent = message.name;
    time.textContent = new Intl.DateTimeFormat('vi', { hour: '2-digit', minute: '2-digit' }).format(new Date(message.at));
    body.textContent = message.text;
    heading.append(author, time); item.append(heading, body); list.append(item);
    known.set(message.id, item); trim();
  }
  function flush() { frame = undefined; if (disposed) return; for (const message of queue.splice(0)) render(message); trim(); }
  function connect() {
    if (disposed) return;
    status.textContent = 'Đang kết nối'; root.dataset.connected = 'false';
    clientConnection=window.mqtt.connect(broker,{clientId:`frh_${crypto.randomUUID()}`,clean:true,protocolVersion:4,keepalive:30,reconnectPeriod:3000,connectTimeout:10000,queueQoSZero:false});
    clientConnection.on('connect',()=>{
      clientConnection.subscribe(topic,{qos:0},(error,granted)=>{
        if(disposed)return;
        if(error || granted?.some(item=>item.qos===128)){status.textContent='Phòng chưa sẵn sàng';return;}
        subscribed=true;status.textContent='Đã kết nối';root.dataset.connected='true';
      });
    });
    clientConnection.on('message', (receivedTopic, payload) => {
      if (disposed || receivedTopic!==topic || payload.length > 4096) return;
      try {
        const message = parseMessage(JSON.parse(payload.toString()));
        if (!message) return;
        queue.push(message); if (queue.length > 32) queue.shift();
        frame ??= requestAnimationFrame(flush);
      } catch { /* Untrusted/malformed public-room payloads are ignored. */ }
    });
    clientConnection.on('error', () => { status.textContent = 'Mạng gián đoạn'; });
    clientConnection.on('close', () => {
      if (disposed) return;
      subscribed=false;
      root.dataset.connected = 'false'; status.textContent = 'Đang thử lại';
    });
  }
  async function send(event) {
    event.preventDefault();
    const text = input.value.trim(); if (!text || text.length > 240) return;
    if (Date.now() - lastSent < 1500) { feedback.textContent = 'Chờ một chút trước tin tiếp theo nhé.'; return; }
    if (!subscribed || !clientConnection?.connected) { feedback.textContent = 'Đợi phòng chat kết nối rồi gửi nhé.'; return; }
    lastSent = Date.now();
    const message = parseMessage({ v: 1, id: crypto.randomUUID(), client, name: name.value.trim().slice(0, 20) || 'Khách', text, at: Date.now() });
    render(message, true); input.value = ''; counter.textContent = '0/240'; picker.hidden = true; toggle.setAttribute('aria-expanded', 'false');
    feedback.textContent = 'Đang gửi…';
    clientConnection.publish(topic,JSON.stringify({...message,v:1}),{qos:0,retain:false},error=>{
      if(disposed)return;
      if(error){known.get(message.id)?.classList.add('failed');known.get(message.id)?.classList.remove('pending');feedback.textContent='Gửi chưa được. Kiểm tra kết nối phòng chat.';return;}
      known.get(message.id)?.classList.remove('pending');
      feedback.textContent = 'Đã gửi · Tin cũ tự rời khung khi đầy.';
    });
  }
  for (const emoji of EMOJI) {
    const button = document.createElement('button'); button.type = 'button'; button.textContent = emoji; button.setAttribute('aria-label', `Chèn ${emoji}`);
    button.addEventListener('click', () => { const start = input.selectionStart ?? input.value.length, end = input.selectionEnd ?? start; if (input.value.length - (end-start) + emoji.length > 240) return; input.setRangeText(emoji, start, end, 'end'); counter.textContent = `${input.value.length}/240`; input.focus(); picker.hidden = true; toggle.setAttribute('aria-expanded', 'false'); });
    picker.append(button);
  }
  listen(toggle, 'click', () => { picker.hidden = !picker.hidden; toggle.setAttribute('aria-expanded', String(!picker.hidden)); });
  listen(input, 'input', () => { counter.textContent = `${input.value.length}/240`; });
  listen(input, 'keydown', event => { if (event.key === 'Enter' && !event.isComposing) { event.preventDefault(); form.requestSubmit(); } if (event.key === 'Escape') { picker.hidden = true; toggle.setAttribute('aria-expanded','false'); } });
  listen(form, 'submit', send);
  const observer = new ResizeObserver(trim); observer.observe(list);
  // Nhường băng thông cho video: chỉ kết nối khi khung chat ở gần màn hình và video đã chạy,
  // hoặc ngay khi người xem chạm vào chat.
  let begun = false, delay;
  const begin = () => {
    if (begun || disposed) return;
    begun = true; clearTimeout(delay); visible.disconnect();
    loadMqtt().then(connect).catch(()=>{if(!disposed)status.textContent='Chat chưa tải được';});
  };
  const visible = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    visible.disconnect();
    const video = document.querySelector('video');
    if (video && !video.paused && video.readyState > 2) begin();
    else { delay = setTimeout(begin, 2500); document.addEventListener('playing', begin, true); removers.push(() => document.removeEventListener('playing', begin, true)); }
  }, { rootMargin: '200px 0px' });
  visible.observe(root);
  listen(root, 'pointerdown', begin); listen(root, 'focusin', begin);
  return () => { disposed = true; clearTimeout(delay); visible.disconnect(); if (frame) cancelAnimationFrame(frame); observer.disconnect(); removers.forEach(remove => remove()); clientConnection?.removeAllListeners();clientConnection?.end(true); queue.length = 0; known.clear(); };
}
