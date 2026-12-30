'use strict';
let pagePreviews,posterJob,heroTimeout,posterTimeout,clipObserver;
const clipImages=new Map();
// Keep cover URLs stable while their bytes remain unchanged.
const cardsByCover=new Map();
let cardObserver;
// Keep images in the current view and preserve the persistent backend cache.
function trimPreviews(){
  if(!document.hidden)return;
  const before=stills.size+cardsByCover.size+clipImages.size;
  const active=new Set([...document.images].map(img=>img.src));
  for(const [key,frame] of stills)if(!active.has(frame.src))releaseStill(key);
  for(const [id,img] of clipImages)if(!img.isConnected){
    img.removeAttribute('src');
    clipImages.delete(id);
  }
  const bounds=$('main').getBoundingClientRect();
  const used=new Set(),outside=[];
  for(const el of document.querySelectorAll('.poster img[data-card]')){
    const rect=el.getBoundingClientRect();
    if(bounds.width&&bounds.height&&(rect.bottom<=bounds.top||rect.top>=bounds.bottom||
      rect.right<=bounds.left||rect.left>=bounds.right))outside.push(el);
    else used.add(el.dataset.card);
  }
  for(const el of outside){
    active.delete(el.src);
    el.src='assets/city.svg';
  }
  pruneCards(games.filter(g=>used.has(g.id)||active.has(cardsByCover.get(g.image)?.url)));
  return before>stills.size+cardsByCover.size+clipImages.size;
}

function resumePreviews(){
  if(document.hidden){
    cardObserver?.disconnect();
    cancelPoster();
    return;
  }
  observeCards(games);
  const poster=$('stage')?.querySelector('img');
  if(poster&&cutReady&&focused?.ok&&poster.getAttribute('src')===image(game))preloadPoster(focused,ticket);
}

function pruneCards(rows){
  cardObserver?.disconnect();
  const keep=new Set(rows.map(g=>g.image));
  for(const [cover,entry] of cardsByCover)if(!keep.has(cover)||entry.done&&!entry.url){
    if(entry.url)URL.revokeObjectURL(entry.url);
    cardsByCover.delete(cover);
  }
}
function cardImage(g){
  if(!g.image)return image(g);
  const entry=cardsByCover.get(g.image);
  return entry?.url||(entry?.done?g.image:null);
}
function requestCard(g){
  let entry=cardsByCover.get(g.image);
  if(entry)return entry.pending;
  entry={};
  cardsByCover.set(g.image,entry);
  entry.pending=api.card(g.id).then(bytes=>{
    if(cardsByCover.get(g.image)===entry&&bytes?.byteLength){
      entry.url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
    }
  }).catch(()=>{}).finally(()=>{entry.done=true;});
  return entry.pending;
}
function observeCards(list){
  cardObserver?.disconnect();
  if(document.hidden)return;
  const byId=new Map(list.map(g=>[g.id,g]));
  const observer=cardObserver=new IntersectionObserver(entries=>{
    if(document.hidden||observer!==cardObserver)return;
    for(const {target,isIntersecting} of entries){
      if(!isIntersecting||!target.isConnected)continue;
      observer.unobserve(target);
      const g=byId.get(target.dataset.card);
      if(!g?.image)continue;
      const apply=()=>{
        if(!document.hidden&&observer===cardObserver&&target.isConnected)target.src=cardImage(g)||image(g);
      };
      if(cardImage(g))apply();
      else void requestCard(g).then(apply);
    }
  },{rootMargin:'120px'});
  document.querySelectorAll('.poster img[data-card]').forEach(el=>observer.observe(el));
}
function cancelPoster(){
  clearTimeout(posterTimeout);
  posterJob?.abort();
  posterJob=null;
}
function stopPreviews(){
  clearTimeout(heroTimeout);
  clipObserver?.disconnect();
  clipObserver=null;
  pagePreviews?.abort();
  pagePreviews=null;
}
async function still(query,key,signal){
  if(stills.has(key))return stills.get(key);
  const frame=await api.frame(query);
  if(!frame)return null;
  const result=await dashCover(frame,signal);
  if(!result||signal.aborted)return null;
  if(stills.has(key))return stills.get(key);
  const {blob,...metadata}=result;
  const item={...metadata,src:URL.createObjectURL(blob)};
  if(stills.size>=10)releaseStill(stills.keys().next().value);
  stills.set(key,item);
  return item;
}
function preloadPoster(e,i){
  cancelPoster();
  posterJob=new AbortController();
  const {signal}=posterJob;
  const img=$('stage')?.querySelector('img');
  const sessionId=current.id;
  posterTimeout=setTimeout(async()=>{
    if(signal.aborted||!img?.isConnected||document.hidden)return;
    try{
      // Reuse the cover JPEG for the same event to avoid opening another MSE session.
      const cached=[...stills].find(([key,item])=>key.startsWith(sessionId+':hero:')&&
        item.id===e.id&&item.timeMs===e.timeMs&&item.kind===e.kind);
      const frame=cached?.[1]??await still({sessionId,id:e.id,...(e.kind==='manual'?{atMs:e.timeMs}:{})},
        sessionId+':event:'+e.id,signal);
      if(frame&&!signal.aborted&&ticket===i&&img.isConnected)img.src=frame.src;
    }catch{/* La carátula sigue visible. */}
  },240);
}
function startPreviews(){
  pagePreviews=new AbortController();
  const {signal}=pagePreviews;
  const hero=$('heroArt'),session=latest(record);
  let cursor=0,total=1,rotation;
  const mode=['steam','fixed'].includes(api?.coverMode) ? api.coverMode :
    (typeof visualPreferences==='undefined' ? 'dynamic' : visualPreferences.cover());
  const reduced=mode==='fixed'||matchMedia('(prefers-reduced-motion: reduce)').matches;
  async function advance(){
    if(signal.aborted||!hero?.isConnected||!session)return;
    if(document.hidden)return;
    if($('dialog').open||!hero.getClientRects().length||hero.getBoundingClientRect().bottom<0){
      heroTimeout=setTimeout(advance,3000);return;
    }
    try{
      const index=Math.floor(cursor*total/Math.min(total,4));
      rotation=new AbortController();
      const job=rotation.signal;
      const result=await still({sessionId:session.id,index},session.id+':hero:'+index,job);
      if(!result||job.aborted||!hero.isConnected)return;
      const next=new Image();
      next.src=result.src;
      await next.decode();
      if(job.aborted||!hero.isConnected)return;
      hero.src=next.src;
      hero.classList.add('realFrame');
      total=result.count;
      cursor=(cursor+1)%Math.min(total,4);
      if(total>1&&!reduced)heroTimeout=setTimeout(advance,9000);
    }catch{/* Sin soporte para el códec o fragmento caducado. */}
  }
  if(hero&&session){
    // The catalog already selected Steam artwork or a fallback illustration.
    if(mode==='steam')hero.classList.add('realFrame');
    else{
      const schedule=()=>{
        clearTimeout(heroTimeout);
        rotation?.abort();
        if(document.hidden)return;
        if(!hero.classList.contains('realFrame'))heroTimeout=setTimeout(advance,280);
        else if(total>1&&!reduced)heroTimeout=setTimeout(advance,9000);
      };
      signal.addEventListener('abort',()=>rotation?.abort(),{once:true});
      document.addEventListener('visibilitychange',schedule,{signal});
      if(!document.hidden)heroTimeout=setTimeout(advance,280);
    }
  }
  // Send visible clip IDs to the backend one at a time.
  const queue=[];
  let busy=false;
  async function processClips(){
    if(busy||document.hidden||signal.aborted)return;
    busy=true;
    try{
      while(queue.length&&!signal.aborted&&!document.hidden){
        const el=queue.shift();
        if(!el.isConnected)continue;
        const id=el.dataset.id;
        const img=el.querySelector('.poster img');
        try{
          let thumbnail=clipImages.get(id);
          if(!thumbnail){
            const bytes=await api.thumbnail(id);
            if(signal.aborted)return;
            if(document.hidden){queue.unshift(el);return;}
            if(!bytes?.byteLength||!img.isConnected)continue;
            thumbnail=new Image();
            thumbnail.alt='';
            const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
            try{
              thumbnail.src=url;
              await thumbnail.decode();
            }finally{URL.revokeObjectURL(url);}
            if(signal.aborted)return;
            if(document.hidden){queue.unshift(el);return;}
            if(clipImages.size>=12)clipImages.delete(clipImages.keys().next().value);
            clipImages.set(id,thumbnail);
          }
          if(img.isConnected)img.replaceWith(thumbnail);
        }catch{/* El MP4 puede haberse movido. */}
      }
    }finally{busy=false;}
  }
  clipObserver=new IntersectionObserver(entries=>{
    if(signal.aborted)return;
    for(const entry of entries)if(entry.isIntersecting){
      clipObserver.unobserve(entry.target);
      queue.push(entry.target);
    }
    void processClips();
  },{rootMargin:'120px'});
  document.addEventListener('visibilitychange',processClips,{signal});
  document.querySelectorAll('.clip[data-id]').forEach(el=>clipObserver.observe(el));
}
