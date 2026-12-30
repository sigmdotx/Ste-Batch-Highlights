'use strict';
let includeMissing=false,preparing=false,dashPlayer=null,cutReady=null,paddingTimer,resumeAfterEdit;
const unknown=e=>['metadata','unknown'].includes(e.kind);
const eventName=e=>(labels[e.kind]||'Evento')+(e.count>1?' ×'+e.count:'');
const eventIcon=e=>unknown(e)?'<span class="unknownIcon" aria-hidden="true">?</span>':
  icon(['kill','multikill','streak'].includes(e.kind)?'event':paths[e.kind]?e.kind:'marker');
const visible=()=>current.events.filter(e=>(includeMissing||e.ok)&&(kind==='all'||kind===e.kind));
const request=e=>({sessionId:current.id,id:e.id,...(e.kind==='manual'?{atMs:e.timeMs}:{}),...(e.spanMs>=60000?{fromFirst:true}:{}),...trimState(e).values});
const pct=t=>Math.min(100,Math.max(0,100*t/current.durationMs));
function decimal(ms){return (ms/1000).toLocaleString('es-CL',{maximumFractionDigits:3})+' s';}
function point(timeMs){
  return {id:current.id+'-manual-'+timeMs,kind:'manual',timeMs,ok:true,count:1};
}
function initialPoint(){
  const [a,b]=current.ranges[0];
  return point(a+Math.min(15000,Math.floor((b-a)/2)));
}
async function openSession(id,selection){
  const session=record.history.find(s=>s.id===id);
  if(!session||loading)return;
  if(!usable(session)){
    modal('Sesión sin grabación',`<p>${esc(game.name)} · ${asDate(session.stamp)} · ${asTime(session.stamp)}</p>
      <p class="note">${statusText[session.state]} · ${numberOf(session.count,'evento')}. Los datos se conservan en el historial.</p>`,
      '<button class="primary" data-act="help">Revisar grabaciones</button>');
    return;
  }
  stopPreviews();
  loading=true;
  const b=document.querySelector('[data-act="session"][data-id="'+id+'"]');
  if(b)b.setAttribute('aria-busy','true');
  try{
    const detail=await api.review(id);
    if(!detail.ranges.length){
      void api.closeReview(id).catch(()=>{});
      modal('La grabación cambió','<p>Ya no encontramos un tramo con audio y video para esta sesión.</p>',
        '<button class="primary" data-act="refreshFromDialog">Actualizar biblioteca</button>');
      return;
    }
    current={...session,...detail,picked:new Set()};
    current.events.sort((a,b)=>(a.timeMs??Infinity)-(b.timeMs??Infinity));
    kind='all';includeMissing=false;
    const chosen=current.events.find(e=>e.ok&&e.id===selection?.id);
    focused=chosen||current.events.find(e=>e.ok&&!unknown(e))||current.events.find(e=>e.ok)||initialPoint();
    if(selection?.kind==='manual'&&inRange(selection.timeMs))focused=point(selection.timeMs);
    navigate('editor');
  }finally{loading=false;b?.removeAttribute('aria-busy');}
}
function inRange(t){return current.ranges.some(([a,b])=>a<=t&&t<b);}
function editor(){
  const heading=`<div class="bar">
    <h2>${esc(game.name)} · Revisión de sesión</h2><button class="link" data-act="home">${icon('back')}Biblioteca</button></div>`;
  return heading+`<div class="editor">
    <div class="panel" id="preview"></div>
    <section class="panel events"><div class="pair eventHead"><h3>Eventos y secuencias</h3>
      <label class="missingToggle" title="Mostrar eventos sin grabación">
        <input type="checkbox" id="showMissing" aria-label="Mostrar eventos sin grabación" ${includeMissing?'checked':''}>
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
          <path d="M3 3l18 18M10 6h4a2 2 0 0 1 2 2v4l5-3v7l-3-2M14 18H5a2 2 0 0 1-2-2V8q0-1 1-1"/>
        </svg>
      </label>
      <select id="kind" aria-label="Filtrar eventos"><option value="all">Todos</option>
      ${[...new Set(current.events.map(e=>e.kind))].map(k=>`<option value="${esc(k)}" ${k===kind?'selected':''}>${esc(unknown({kind:k})?'Evento desconocido':labels[k]||'Evento')}</option>`).join('')}</select></div>
      <div class="batchBar">
        <button class="link" data-act="clearPicks" id="clearPicks" disabled>${icon('close')}Deseleccionar todos</button>
        <span role="status" class="pickCount" id="pickCount" hidden></span>
      </div>
      <div class="list"><div id="eventList"></div></div>
    </section></div>`;
}
// Preserve session time and debounce rapid edits before fetching new segments.
function reloadAdjusted(){
  const video=$('inlineMedia');
  const resume=video&&cutReady&&dashPlayer?{time:cutReady.start+dashPlayer.elapsed(),paused:video.paused}:resumeAfterEdit;
  // Keep controls mounted when committing one field and clicking another.
  // Playback and export confirmation validate the interval again in Electron.
  const {span,values}=trimState(focused);
  const start=span.t-values.beforeMs,end=span.end+values.afterMs;
  if(resume){
    disposePlayer();
    showPoster(focused);
    preloadPoster(focused,ticket);
    $('seek').disabled=true;
    $('absoluteTime').textContent=fmt(focused.timeMs);
    $('playhead').style.left=pct(focused.timeMs)+'%';
    document.querySelector('.playingEvent')?.classList.remove('playingEvent');
  }
  cutReady={start,end,length:end-start};
  $('seek').max=cutReady.length;
  wireTrim(focused,cutReady);
  const status=$('eventList').querySelector('.focus button small');
  if(status&&!unknown(focused))status.textContent=edits.has(focused.id)?'Ajustado':'Exportable';
  if(!resume)return;
  resumeAfterEdit=resume;
  const token=ticket;
  paddingTimer=setTimeout(()=>{
    if(token!==ticket||!cutReady||$('dialog').open)return;
    resumeAfterEdit=null;
    void playEvent(resume);
  },600);

}
// Keep the session when switching events. Release it when leaving the editor.
function leaveReview(){
  disposePlayer();
  if(!current)return;
  const prefix=current.id+':event:';
  for(const key of stills.keys())if(key.startsWith(prefix))releaseStill(key);
  void api.closeReview(current.id).catch(()=>{});
  current=focused=null;
}
function disposePlayer(){
  cancelPoster();
  ++ticket;
  clearTimeout(paddingTimer);
  resumeAfterEdit=null;
  cutReady=null;
  dashPlayer?.dispose();
  dashPlayer=null;
}
function eventTimeline(){
  const at=pct(focused.timeMs);
  const label=eventName(focused)+' · '+fmt(focused.timeMs);
  return `<div class="session-track"><div class="pair"><b>Línea de tiempo</b>
    <small><span id="absoluteTime">${fmt(focused.timeMs)}</span> / ${fmt(current.durationMs)}</small></div>
    <div class="markers" id="sessionRail">
      ${current.ranges.map(([a,b])=>`<i class="hasMedia" style="left:${pct(a)}%;width:${pct(b)-pct(a)}%"></i>`).join('')}
      <span class="pennant ${at>85?'reverse':''}" style="left:${at}%" role="img" title="${esc(label)}" aria-label="${esc(label)}">
        <span>${eventIcon(focused)}</span></span>
      <i id="playhead" style="left:${at}%"></i>
    </div><div class="railHint"><span>Haz clic para elegir un punto</span><span>Gris · Sin grabación</span></div></div>`;
}
function pickEvent(id){
  const selected=current.events.find(e=>e.id===id);
  if(!selected)return;
  focused=selected;
  redrawEditor();
}
function scrollRow(row){
  if(!row)return;
  const list=$('eventList'),a=list.getBoundingClientRect(),b=row.getBoundingClientRect();
  if(b.top<a.top||b.bottom>a.bottom)list.scrollTop+=b.top-a.top-(a.height-b.height)/2;
}
function selectManual(t){
  if(!inRange(t)){notify('Esta zona no tiene grabación. Selecciona un tramo turquesa.');return;}
  focused=point(t);
  redrawEditor();
}
function wireTimeline(){
  const rail=$('sessionRail');
  rail.onclick=ev=>{
    if(preparing||ev.target.closest('button'))return;
    const rect=rail.getBoundingClientRect();
    selectManual(Math.min(current.durationMs-1,Math.floor((ev.clientX-rect.left)*current.durationMs/rect.width)));
  };
}
// Focus moves the player. Only checkboxes change the export selection.
function syncPicks(){
  if(!$('pickCount'))return;
  const count=current.picked.size;
  for(const box of $('eventList').querySelectorAll('[data-pick]')){
    box.checked=current.picked.has(box.dataset.pick);
    box.closest('.event').classList.toggle('picked',box.checked);
  }
  const hidden=count-visible().filter(e=>current.picked.has(e.id)).length;
  $('pickCount').hidden=!count;
  $('pickCount').textContent=numberOf(count,'clip');
  $('pickCount').title=hidden?numberOf(hidden,'clip')+' fuera del filtro':'Clips seleccionados';
  $('clearPicks').disabled=!count;
  const action=$('exportCut');
  action.hidden=!count&&!cutReady;
  action.disabled=!!exporting;
  action.innerHTML=icon('download')+(count>1?'Exportar todos los clips':count?'Exportar clip seleccionado':'Exportar este clip');
}
function togglePick(box){
  const id=box.dataset.pick;
  if(box.checked && current.events.some(e=>e.id===id&&e.ok))current.picked.add(id);
  else current.picked.delete(id);
  syncPicks();
}
function redrawEditor(){
  if(!$('eventList'))return;
  disposePlayer();
  const list=$('eventList'),scroll=list.scrollTop,rows=visible();
  list.innerHTML=rows.map(e=>`<div class="event ${e===focused?'focus':''} ${e.ok?'':'missing'}">
    <label class="clipPick" title="${e.ok?'Seleccionar para exportar':'Sin grabación'}">
      <input type="checkbox" aria-label="Seleccionar ${esc(eventName(e))} · ${fmt(e.timeMs)}" ${e.ok?'data-pick="'+e.id+'"':'disabled'}>
    </label>
    <button data-act="focus" data-id="${e.id}" aria-pressed="${e===focused}" title="${e.ok?'Disponible':esc(reasons[e.reason]||'Sin video')}">
      <span class="badge ${esc(e.kind)}">${eventIcon(e)}</span>
      <span><b>${eventName(e)}</b><small>${unknown(e)?'Desconocido':e.ok?edits.has(e.id)?'Ajustado':'Exportable':esc(reasons[e.reason]||'Sin video')}</small></span>
      <time>${fmt(e.timeMs)}</time></button></div>`).join('')||
    empty(current.events.length?'Sin coincidencias. Puedes elegir un punto en la línea de tiempo.':'Esta grabación no tiene eventos. Selecciona un punto en la franja turquesa para recortarla.');
  list.scrollTop=scroll;
  scrollRow(list.querySelector('.focus'));
  void drawCut();
}
async function drawCut(){
  const i=++ticket,e=focused,panel=$('preview');
  panel.innerHTML=`<div class="player" id="stage"><div class="cut-title">Calculando intervalo…</div></div>${eventTimeline()}<div class="trim"><div id="cutTools"></div>
      <button class="primary one" id="exportCut" data-act="one" hidden></button></div>`;
  syncPicks();
  wireTimeline();
  if(!e.ok){
    $('stage').innerHTML=`<div class="cut-title"><b>Sin video en este punto</b>${esc(reasons[e.reason]||'Fuera de la grabación')}</div>`;
    return;
  }
  try{
    const cut=await api.preview(request(e));
    if(i!==ticket)return;
    cutReady=cut;
    showPoster(e);
    preloadPoster(e,i);
    $('cutTools').innerHTML=trimPanel(e,cut);
    wireTrim(e,cut);
    syncPicks();
    $('seek').oninput=()=>{dashPlayer?.seek(Number($('seek').value));};
  }catch(err){if(i===ticket)$('stage').innerHTML=empty(reportError(err));}
}
function showPoster(e){
  const stage=$('stage');
  stage.innerHTML=`<img src="${image(game)}" alt=""><div class="cut-title"><b>${eventName(e)}</b><span>${fmt(e.timeMs)}</span>
    <button class="outline" data-act="playEvent">${icon('play')}Reproducir recorte</button></div>`;
}

function followPlayback(video,cut,events){
  const ms=Math.min(cut.length,dashPlayer.elapsed()),time=cut.start+ms;
  $('absoluteTime').textContent=fmt(time);
  $('playhead').style.left=pct(time)+'%';
  $('seek').value=ms;
  $('seek').style.setProperty('--played',100*ms/cut.length+'%');
  const active=events.findLast(e=>e.timeMs<=time);
  const id=active?.id;
  if((video.dataset.last||'')===(id||''))return;
  video.dataset.last=id||'';
  for(const el of document.querySelectorAll('.playingEvent'))el.classList.remove('playingEvent');
  if(!id)return;
  const row=$('eventList').querySelector('[data-id="'+id+'"]')?.parentElement;
  row?.classList.add('playingEvent');
  scrollRow(row);
}
async function playEvent(resume){
  if(!focused?.ok||!cutReady||preparing)return;
  clearTimeout(paddingTimer);resumeAfterEdit=null;
  const e=focused,cut=cutReady,i=ticket,stage=$('stage');
  cancelPoster();
  preparing=true;
  stage.setAttribute('aria-busy','true');
  stage.innerHTML='<div class="stageLoad" role="status"><img src="assets/logo.png" alt="">Leyendo fragmentos de Steam…</div>';
  const controls=[...document.querySelectorAll('.editor button:enabled,.editor input:enabled,.editor select:enabled')];
  controls.forEach(c=>c.disabled=true);
  let player;
  function failed(error){
    if(ticket!==i)return;
    console.warn('[DASH] No se pudo reproducir el tramo.');
    player?.dispose();
    dashPlayer=null;
    showPoster(e);
    $('seek').disabled=true;
    const reason=document.createElement('small');
    reason.textContent=reportError(error);
    stage.querySelector('.cut-title').append(reason);
  }
  try{
    const dash=await api.play(request(e));
    if(ticket!==i){await api.release(dash.token);return;}
    const video=document.createElement('video');
    video.id='inlineMedia';video.controls=true;video.playsInline=true;
    stage.prepend(video);
    player=dashPlayer=dashSession(video,dash,failed);
    const events=visible().filter(a=>a.ok&&a.timeMs>=cut.start&&a.timeMs<cut.end);
    const tick=()=>{if(i===ticket&&dashPlayer===player)followPlayback(video,cut,events);};
    await player.init(resume?resume.time-cut.start:0);
    if(ticket!==i||dashPlayer!==player)return;
    stage.querySelector('.stageLoad')?.remove();
    video.ontimeupdate=tick;video.onseeked=tick;
    $('seek').disabled=false;
    tick();
    if(!resume?.paused)void video.play().catch(error=>{
      if(error.name!=='AbortError'&&error.name!=='NotAllowedError'&&dashPlayer===player)failed(error);
    });
  }catch(error){
    if(error.name!=='AbortError')failed(error);
  }finally{
    stage.removeAttribute('aria-busy');
    controls.forEach(c=>c.disabled=false);
    if($('exportCut'))$('exportCut').disabled=!!exporting;
    preparing=false;
  }
}


// Run only when explicitly invoked from the renderer console.
function diagnosticarSesion(){
  if(!current){console.info('Primero abre una sesión.');return;}
  const {ranges,events}=current;
  console.table(ranges.map(([a,b])=>({inicioMs:a,finExclusivoMs:b,duracionMs:b-a})));
  console.table(events.map(e=>({tipo:e.kind,tiempoMs:e.timeMs,ok:e.ok,motivo:e.reason})));
  return {juego:game.name,estado:current.state,tramos:ranges.length,
    eventos:events.length,seleccionables:events.filter(e=>e.ok).length,
    entrada:focused?.kind,recorte:cutReady};
}

function diagnosticarDASH(){
  const state=dashPlayer?.status()??{motor:'Sin reproducción activa',motivo:document.querySelector('#stage .cut-title small')?.textContent};
  console.table(state);
  return state;
}

// Sample Electron only. External FFmpeg and other Windows processes are excluded.
async function medirDASH(){
  const player=dashPlayer,v=$('inlineMedia');
  if(!player||!v||v.paused||preparing)throw Error('Reproduce un recorte con al menos ocho segundos por delante.');
  const initial=player.status();
  let prev=await api.metrics();
  const start=prev.now;
  let sum=0,peak=0;
  for(let i=0;i<8;i++){
    await new Promise(resolve=>setTimeout(resolve,1000));
    if(player!==dashPlayer||v.paused||v.seeking)throw Error('Medición interrumpida. Mantén el recorte en reproducción.');
    const next=await api.metrics();
    let delta=0,count=0;
    for(const proc of next.rows){
      const prior=prev.rows.find(x=>x.pid===proc.pid);
      if(!prior)continue;
      if(!Number.isFinite(proc.seconds)||!Number.isFinite(prior.seconds))throw Error('Esta versión de Electron no informa el tiempo de CPU acumulado.');
      delta+=Math.max(0,proc.seconds-prior.seconds);
      count++;
    }
    if(!count)throw Error('Faltan contadores de procesos de Electron.');
    sum+=delta;
    peak=Math.max(peak,100000*delta/((next.now-prev.now)*prev.logical));
    prev=next;
  }
  const final=player.status();
  const report={pistas:final.pistas,segundos:+((prev.now-start)/1000).toFixed(2),
    cpuElectronMediaPct:+(100000*sum/((prev.now-start)*prev.logical)).toFixed(2),
    cpuElectronMaxIntervaloPct:+peak.toFixed(2),estadoGlobalVideoDecode:prev.decode,
    frames:final.frames-initial.frames,descartados:final.descartados-initial.descartados,
    MiBLeidos:+(final.MiB-initial.MiB).toFixed(2)};
  console.table(report);
  return report;
}
