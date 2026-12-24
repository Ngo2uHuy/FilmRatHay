(function () {
  const config = window.FilmRatHayAds || {};
  if (!config.enabled || !/^ca-pub-\d+$/.test(config.client || '')) return;
  const slots=config.slots || {}, seen=new WeakSet();
  let script;
  function loadScript() {
    return script ??= new Promise((resolve,reject)=> {
      const tag=document.createElement('script');tag.async=true;tag.crossOrigin='anonymous';
      tag.src='https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client='+encodeURIComponent(config.client);
      tag.onload=resolve;tag.onerror=reject;document.head.append(tag);
    });
  }
  async function mount(root) {
    if (!root.isConnected || root.dataset.adMounted==='true') return;
    root.dataset.adMounted='true';
    const content=root.querySelector('.ad-content');if(!content)return;
    const ad=document.createElement('ins');ad.className='adsbygoogle';ad.style.display='block';
    ad.dataset.adClient=config.client;ad.dataset.adSlot=slots[root.dataset.adPlacement];ad.dataset.adFormat='auto';ad.dataset.fullWidthResponsive='true';content.replaceChildren(ad);
    try { await loadScript(); if(root.isConnected)(window.adsbygoogle=window.adsbygoogle||[]).push({}); }
    catch { content.textContent='Quảng cáo chưa sẵn sàng'; }
  }
  const observer='IntersectionObserver' in window ? new IntersectionObserver(entries=>{
    for(const entry of entries) if(entry.isIntersecting){observer.unobserve(entry.target);void mount(entry.target);}
  },{rootMargin:'300px 0px'}) : null;
  function visit(node, removed=false) {
    if (!(node instanceof Element)) return;
    const roots=[...(node.matches('.ad-slot[data-ad-placement]')?[node]:[]),...node.querySelectorAll('.ad-slot[data-ad-placement]')];
    for(const root of roots){
      if(removed){observer?.unobserve(root);continue;}
      if(seen.has(root)||!/^\d+$/.test(slots[root.dataset.adPlacement]||''))continue;
      seen.add(root);root.dataset.adActive='true';if(observer)observer.observe(root);else void mount(root);
    }
  }
  const mutations=new MutationObserver(records=>{for(const record of records){record.addedNodes.forEach(node=>visit(node));record.removedNodes.forEach(node=>visit(node,true));}});
  mutations.observe(document.documentElement,{childList:true,subtree:true});visit(document.documentElement);
}());
