// One viewport observer and at most three concurrent profile lookups.
const entries = new WeakMap(), cache = new Map(), queue = [];
let running = 0, observer;
async function portrait(name) {
  if (cache.has(name)) return cache.get(name);
  const request = (async () => {
    try {
      const response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(name.replace(/\s+/g, '_'))}`, {signal:AbortSignal.timeout(8000)});
      if (!response.ok) return null;
      const value = (await response.json())?.thumbnail?.source;
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  })();
  cache.set(name, request);
  if (cache.size > 100) cache.delete(cache.keys().next().value);
  return request;
}
function drain() {
  while (running < 3 && queue.length) {
    const job = queue.shift();
    if (job.stopped || !job.element.isConnected) continue;
    running++;
    void portrait(job.name).then(src => {
      if (!src || job.stopped || !job.element.isConnected) return;
      const image = document.createElement('img');
      image.className='cast-portrait';image.alt=job.name;image.width=64;image.height=64;image.loading='lazy';image.decoding='async';
      image.addEventListener('error',()=>image.remove(),{once:true});
      image.src=src;
      job.element.querySelector('.cast-avatar')?.append(image);
    }).finally(()=>{running--;drain();});
  }
}
export function observePortrait(element, name) {
  if (entries.has(element)) return;
  const job={element,name,stopped:false};entries.set(element,job);
  if (!('IntersectionObserver' in window)) {queue.push(job);drain();return;}
  observer ??= new IntersectionObserver(items=>{
    for(const item of items) if(item.isIntersecting) {
      observer.unobserve(item.target);const entry=entries.get(item.target);
      if(entry)queue.push(entry);
    }
    drain();
  },{rootMargin:'160px 0px'});
  observer.observe(element);
}
export function disposePortrait(element) {
  const job=entries.get(element);if(job) {job.stopped=true;const index=queue.indexOf(job);if(index>=0)queue.splice(index,1);}
  observer?.unobserve(element);entries.delete(element);
}
