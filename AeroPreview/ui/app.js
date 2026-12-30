"use strict";

// The renderer accesses desktop features only through the preload bridge.
const $ = id => document.getElementById(id);
const escapeHtml = value => String(value).replace(/[&<>"']/g,
  c => ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
const paths = {
  minimize:'M3 12h18',maximize:'M4 4h16v16H4Z',restore:'M8 8V3h13v13h-5M3 8h13v13H3Z',
  share:'M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M9 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M8.6 10.5l6.8-4 M8.6 13.5l6.8 4',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  more:'M5 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0 M13 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0 M21 12a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
  funnel:'M3 4h18v2l-7 8v5l-4 2v-7L3 6Z',
  write:'M13 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-8M7 17l1-4L18.5 2.5a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2L11 16l-4 1Zm10-13 3 3M7 8h3',
  refresh:'M20 7V2m0 5h-5M4 17v5m0-5h5M20 7a9 9 0 0 0-16 2m0 8a9 9 0 0 0 16-2',
  grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  folder:'M3 19V5h7l3 3h8v11z M3 11h18',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M15 15l6 6',
  gear:'M10 3h4l1 2 2 1 2-1 2 3-1 2 1 2 1 1-1 4-3 0-2 2-1 2H9l-1-2-2-2H3l-1-4 2-2V9L3 7l3-2 2 1 2-1z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  check:'M5 12l4 4L19 6',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 7v5l4 2',
  history:'M3 11a9 9 0 1 1 3 8 M3 4v7h7 M12 7v5l4 2',
  calendar:'M3 5h18v16H3Z M7 3v4m10-4v4 M3 10h18 M7 14h2m4 0h2',
  film:'M3 4h18v16H3z M7 4v16 M17 4v16 M3 9h4m-4 6h4m10-6h4m-4 6h4',
  play:'M6 4v16l14-8Z', pause:'M6 4h4v16H6z M14 4h4v16h-4z',
  next:'M9 5l7 7-7 7', back:'M15 5l-7 7 7 7', close:'M6 6l12 12 M18 6 6 18',
  info:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M12 11v6m0-10v.5',
  kill:'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0 M12 1v6m0 10v6M1 12h6m10 0h6 M12 12h.1',
  death:'M7 16A8 8 0 1 1 17 16v5H7Z M9 11v1m6-1v1m-5 6v3m4-3v3',
  marker:'M6 3h12v18l-6-5-6 5Z', objective:'M5 21V4l14 4-14 5',
  eye:'M2 12Q12-1 22 12 12 25 2 12Z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M12 1v4m0 14v4',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  scissors:'M9 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M8 8l12 12M8 16 20 4'
};
// Use a chess knight and capture mark for events of any type.
const knight = `<svg class="event-icon" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
  <path fill-rule="evenodd" d="M4 19c.9-2.5 2.9-3.9 5-5.4 1.6-1.2 2.1-2.4 2.2-3.5l-2.3 1.5-2.4.3-2.3 1.8-2.4-2.2 1-2.2L7 4.8 6.7 1l4.7 2.7c1.3.1 2.4.5 3.1 1.2L13.4 6a5 5 0 0 0 4.3 6q1.4 3 1.8 7H4ZM7.2 7.3a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 1 0-2.2 0Z"/>
  <path d="M3.7 20.2h16.2l1 2.5H2.7Z"/>
  <path d="m16.6 3.2 5.5 5.5m0-5.5-5.5 5.5" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round"/>
</svg>`;
const icon = name => name==='event' ? knight : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon));
const fmt = ms => {
  if (!Number.isFinite(ms)) return '—';
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds/3600), Math.floor(seconds/60)%60, seconds%60]
    .slice(seconds >= 3600 ? 0 : 1).map(n => String(n).padStart(2,'0')).join(':');
};
const portraits = {
  cat: `<rect width="48" height="48" fill="#86cdbb"/><path d="M-3 41 34 4h20v44H0" fill="#4e9a93"/>
    <path d="M8 25 10 8 21 15Q24 14 28 15L39 8 40 26Q42 42 24 42T8 25" fill="#122d37"/>
    <path d="m12 14 5 4-5 2m25-6-5 4 5 2" fill="#f2b093"/>
    <path d="M12 24q8-1 9 6-7 1-9-6m24 0q-8-1-9 6 7 1 9-6" fill="#a3f5d4"/>
    <path d="m22 32 4 0-2 3" fill="#f1a38f"/><path d="m5 31 9 1m-8 4 9-2m28-3-9 1m8 4-9-2" stroke="#e4fff7"/>`,
  planet: `<rect width="48" height="48" fill="#3c3865"/><path d="M8 9v6m-3-3h6m26-7v8m-4-4h8m-4 23v6m-3-3h6" stroke="#ffdeaa" stroke-width="1.4"/>
    <circle cx="24" cy="24" r="13" fill="#aa93ec"/><path d="M12 29Q27 27 32 14Q41 22 33 33Q21 43 12 29" fill="#7461b6"/>
    <path d="M11 25C-10 44 26 32 41 18Q49 9 35 14" stroke="#ffd9af" stroke-width="2.6" fill="none"/>`,
  peaks: `<rect width="48" height="48" fill="#b67056"/><circle cx="28" cy="19" r="11" fill="#ffe0a4"/>
    <path d="m0 34 16-21 10 13 8-6 16 17v14H-1" fill="#28424d"/><path d="m8 24 8-11 6 8-5-2-2 3-2-1Z" fill="#ffefcd"/>
    <path d="m0 32 16 5 18-10 15 5v18H0Z" fill="#102833"/>`
};
function avatar(profile){
  const fallback=`<svg class="portrait" viewBox="0 0 48 48" aria-hidden="true">${portraits[profile.avatar]}</svg>`;
  return profile.photo?`<div class="portrait photo">${fallback}<img src="${esc(profile.photo)}" alt=""></div>`:fallback;
}
function notify(message){
  $('toast').textContent=message;
  $('toast').hidden=false;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(() => $('toast').hidden=true,3600);
}
function modal(title,content,actions=''){
  releaseVideo($('dialog').querySelector('video'));
  $('dialog').innerHTML=`<div class="pair"><h2 id="title">${escapeHtml(title)}</h2>
    <button class="square" data-act="close" aria-label="Cerrar">${icon('close')}</button></div>
    <div class="body">${content}</div><div class="foot"><button class="outline" data-act="close">Cerrar</button>${actions}</div>`;
  if(!$('dialog').open)$('dialog').showModal();
}
const bridge=window.highlightAppearance;
const nativeHost=typeof bridge?.setMaterial==='function';
const modeNames={solid:'Sólido',acrylic:'Aero Glass',mica:'Mica'};
let preferredMode='acrylic', activeMode='solid', measuring=false, report=null;
try {
  const value=localStorage.getItem('steam-highlights.material');
  if(Object.hasOwn(modeNames,value) && (nativeHost || value!=='mica'))preferredMode=value;
} catch {}
async function showMaterial(mode){
  let resolved=mode;
  if(nativeHost){
    try { resolved=await bridge.setMaterial(mode); } catch { resolved='solid'; }
  }
  activeMode=resolved;
  const root=document.documentElement;
  root.dataset.material=resolved;
  root.dataset.host=nativeHost?'desktop':'sample';
  return resolved;
}
function describeMode(){
  if(!nativeHost)return 'En el navegador se usa un fondo de muestra. El escritorio real requiere la ventana de Electron incluida.';
  if(activeMode==='solid' && preferredMode!=='solid')return 'El sistema no admite este efecto. Se usa el fondo sólido.';
  return 'Aero muestra las ventanas difuminadas del fondo. Mica usa el papel tapiz. Windows puede desactivar los efectos.';
}
function reportHTML(){
  if(!report)return '';
  const row=(label,r)=>`<div class="row"><b>${label}</b><span>${r.cpu.toFixed(2)} % CPU · ${r.memory===null?'Memoria sin datos':r.memory.toFixed(1)+' MiB privados'}</span></div>`;
  return `<div class="results">${row('Sólido',report.solid)}${row(modeNames[report.mode],report.glass)}
    <small>Promedio de los procesos de Electron. No incluye GPU, compositor de Windows (DWM) ni procesos externos.</small></div>`;
}
// Set the tint and opacity of the layer over the Windows background.
const glassKey='steam-highlights.aero.tint.v1';
const glassDefault={color:'#142233',opacity:40};
let glass={...glassDefault};
try {
  const saved=JSON.parse(localStorage.getItem(glassKey));
  if(/^#[a-f0-9]{6}$/i.test(saved?.color) && Number.isInteger(saved.opacity) && saved.opacity>=10 && saved.opacity<=90)glass=saved;
} catch {}
function tint({color,opacity}){
  const s=document.documentElement.style;
  s.setProperty('--glass-color',color);
  s.setProperty('--glass-opacity',opacity+'%');
}
function readTint(){return {color:$('glassColor').value,opacity:Number($('glassOpacity').value)};}
function previewTint(){
  $('glassOptions').hidden=$('material').value!=='acrylic';
  const picked=readTint();
  $('glassValue').textContent=picked.opacity+' %';
  tint(picked);
}
tint(glass);
function appearanceSettings(){
  const options=Object.entries(modeNames).filter(([k])=>nativeHost || k!=='mica')
    .map(([k,v])=>`<option value="${k}" ${k===preferredMode?'selected':''}>${v}</option>`).join('');
  return `<div class="pair theme-row"><h3>Apariencia</h3><select id="material" aria-label="Apariencia">${options}</select></div>
    <p class="detector-note">${describeMode()}</p>
    <div id="glassOptions">
      <label for="glassColor">Color del cristal</label><input id="glassColor" type="color" value="${glass.color}">
      <label for="glassOpacity">Opacidad del color</label><div class="line"><input id="glassOpacity" type="range" min="10" max="90" value="${glass.opacity}"><output id="glassValue"></output></div>
      <button class="link" data-act="defaultTint">Restablecer color y opacidad</button>
    </div>
    <label class="auto-close"><span><b>Modo de rendimiento</b>
      <small id="performanceHint">Usa la portada de Steam, desactiva los efectos al pasar el cursor y pausa las animaciones en segundo plano.</small></span>
      <input type="checkbox" role="switch" id="performanceMode" aria-describedby="performanceHint"></label>
    <div class="pair cover-row" id="coverRow"><label for="coverStyle">Portada de la última sesión</label>
      <select id="coverStyle"><option value="dynamic">Dinámica</option>
        <option value="fixed">Fotograma fijo</option><option value="steam">Portada de Steam</option></select></div>
    ${nativeHost?`<button class="outline compare" data-act="compare">Comparar consumo con fondo sólido</button>
      <div id="report" role="status">${reportHTML()}</div>`:''}`;
}
async function compare(){
  if(measuring || !nativeHost)return;
  const target=$('material').value;
  const info=$('report');
  if(target==='solid'){
    info.innerHTML='<small>Elige Aero Glass o Mica para compararlo con el fondo sólido.</small>';
    return;
  }
  measuring=true;
  const dialog=$('dialog');
  const controls=[...dialog.querySelectorAll('input:enabled,button:enabled,select:enabled')];
  controls.forEach(element=>element.disabled=true);
  const previous=activeMode;
  try{
    const read=async mode=>{
      if(await showMaterial(mode)!==mode)throw new Error('Sin material');
      info.innerHTML=`<small>Midiendo ${modeNames[mode]}… Mantén el foco en esta ventana hasta que termine la prueba.</small>`;
      return bridge.sample();
    };
    const solid=await read('solid');
    const glass=await read(target);
    report={solid,glass,mode:target};
    info.innerHTML=reportHTML();
  } catch {
    info.innerHTML='<small>Prueba incompleta. Comprueba que tengas Windows 11 22H2 o posterior y mantén el foco en esta ventana.</small>';
  } finally {
    await showMaterial(previous);
    measuring=false;
    controls.forEach(element=>element.disabled=false);
  }
}
$('dialog').addEventListener('cancel',event=>{if(measuring)event.preventDefault()});
showMaterial(preferredMode);



const api=window.steamHighlights;
const esc=escapeHtml;
const labels={kill:'Eliminación',death:'Muerte',assist:'Asistencia',objective:'Objetivo',respawn:'Reaparición',
  marker:'Marcador',achievement:'Logro',round_start:'Inicio de ronda',screenshot:'Captura',
  metadata:'Evento',unknown:'Evento',manual:'Punto manual',streak:'Racha',multikill:'Multikill'};
const statusText={full:'Disponible',partial:'Video parcial',none:'Solo timeline',missing:'Sin índice',
  damaged:'Índice ilegible',mismatch:'Sin sincronizar'};
const reasons={no_recording:'Sin grabación asociada',no_continuous_av:'Faltan fragmentos de audio o video',
  outside_recording:'Fuera de la grabación',missing_index:'Sin índice de Steam',unreadable_index:'Índice ilegible',
  invalid_time:'Tiempo inválido',timing_mismatch:'Desfase de la grabación',short:'Duración insuficiente'};
const prefKey='steam-highlights.ui.settings.v3';
let defaults={beforeMs:15000,afterMs:15000}, closeOnGame=false;
let windows=false,login=false,loading=false,exporting=null,toastTimer;
let profiles=[],games=[],warnings=[],profile,game,record,current,focused;
let refreshAfterBatch=false;
let page='home',filter='all',kind='all',ticket=0,plan=[];
const remembered=new Map(),edits=new Map();
const image=g=>g.thumbnail || g.image || g.steamIcon || 'assets/'+({'1422450':'dusk','730':'dust','518790':'forest','1551360':'race'}[g.id]||'city')+'.svg';
const itemFor=(p,id)=>p.library.find(x=>x.id===id);
const eligible=id=>profiles.filter(p=>id==='all'||itemFor(p,id));
const itemId=()=>page==='exports'?filter:game?.id;
// Sort the catalog by the original UTC timestamp before converting
// dates to the user's local time zone.
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
function localDate(stamp) {
  if(!/^\d{14}$/.test(stamp))return null;
  const date=new Date(`${stamp.slice(0,4)}-${stamp.slice(4,6)}-${stamp.slice(6,8)}T${stamp.slice(8,10)}:${stamp.slice(10,12)}:${stamp.slice(12)}Z`);
  return Number.isFinite(date.getTime())?date:null;
}
const dayFormat=new Intl.DateTimeFormat('es-CL',{day:'2-digit',month:'short',year:'numeric'});
const clockFormat=new Intl.DateTimeFormat('es-CL',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const asDate=stamp=>localDate(stamp)?dayFormat.format(localDate(stamp)).replaceAll('.',''):'Sin fecha';
const asTime=stamp=>localDate(stamp)?clockFormat.format(localDate(stamp)):'—';
const usable=s=>s?.state==='full'||s?.state==='partial';
const latest=r=>r?.history.find(usable);
let diagnosis=null;
function busy(value){
  loading=value;
  $('splash').hidden=!value;
  document.querySelector('header').inert=value;
  document.querySelector('.layout').inert=value;
  $('main').setAttribute('aria-busy',String(value));
}
// Filter before choosing an account or session. Diagnostics retain every ID.
function visibleCatalog(data){
  const games=data.games.filter(g=>{
    const name=typeof g.name==='string'?g.name.trim():'';
    return /^[1-9]\d{0,9}$/.test(g.id) && Number(g.id)<=4294967295 &&
      name && !/^(?:app(?:id)?|juego)\s*#?\s*\d+$/i.test(name) && name!==g.id &&
      !/^(unknown( game)?|desconocido|juego desconocido|custom( game)?|sin nombre)$/i.test(name);
  });
  const ids=new Set(games.map(g=>g.id));
  const profiles=data.profiles.map(p=>({...p,library:p.library.filter(g=>ids.has(g.id))})).filter(p=>p.library.length);
  return {games,profiles};
}
const helpButton=`<button class="outline help-action" data-act="help"><span aria-hidden="true">?</span>Revisar grabaciones</button>`;
function noVideo(){
  const intro=game?`No encontramos una grabación con audio y video para <b>${esc(profile.name)}</b> en <b>${esc(game.name)}</b>.`:
    'No encontramos grabaciones para los juegos reconocidos en esta biblioteca.';
  return `<section class="record-help" aria-labelledby="guideTitle">
    <div class="question" aria-hidden="true">?</div>
    <h1 id="guideTitle">Sin grabaciones disponibles</h1>
    <p>${intro}</p>
    <div class="instructions">
      <h2>Cómo activar las grabaciones en Steam</h2>
      <ol>
        <li><div><h3>Abre los ajustes de Steam</h3><p>En el menú <b>Steam</b>, entra en <b>Parámetros</b> y selecciona <b>Grabación de partidas</b>.</p></div></li>
        <li><div><h3>Activa la grabación en segundo plano</h3><p>Elige <b>Grabar en segundo plano</b>. Comprueba la carpeta de destino, el espacio disponible y la duración que quieres conservar.</p></div></li>
        <li><div><h3>Prueba con una partida nueva</h3><p>Juega unos minutos y reproduce la grabación en Steam. Después, vuelve aquí y actualiza la biblioteca.</p></div></li>
      </ol>
    </div>
    <button class="primary" data-act="refresh">${icon('refresh')}Actualizar biblioteca</button>
    <button class="link trouble-link" data-act="help">Tengo activadas las grabaciones, pero aún tengo problemas ${icon('next')}</button>
  </section>`;
}
function automaticButton(){
  return diagnosis?.manual?'<button class="link" data-act="automatic">Usar detección automática</button>':'';
}
function guide(){
  const audit=diagnosis?.roots.find(a=>a.accountId===profile?.id);
  const row=diagnosis&&game?diagnosticRows(game.id).find(r=>r.a===audit):null;
  modal('Problemas con las grabaciones',`<div class="guide">
    <h3>Comprueba la cuenta y el juego</h3>
    <p>${row?esc(profile.name)+' · '+esc(game.name)+'<br>'+esc(row.counts)+'<br>'+esc(row.coverage):'Revisa si Steam está abierto con la cuenta con la que jugaste.'}</p>
    <h3>Revisa la ubicación</h3>
    <p>Compara la carpeta del cliente Steam que tienes abierto con la que usa la biblioteca. Comprueba que <b>userdata</b> corresponde a la cuenta en uso.</p>
    <code>${esc(diagnosis?.effective||diagnosis?.steam||'Sin detectar')}</code>
    <h3>Confirma que Steam puede reproducir la partida</h3>
    <p>Si Steam todavía la reproduce, comprueba en el diagnóstico si falta el índice, el manifiesto o algún fragmento. Una sesión puede conservar eventos aunque Steam ya haya eliminado el video.</p>
    <p>Si configuraste otra carpeta de grabación, revisa también esa ubicación. La biblioteca busca las grabaciones dentro de cada cuenta de Steam.</p>
    </div>`,'<button class="primary" data-act="diagnostics">Abrir diagnóstico</button>');
}
function diagnosticRows(appId){
  return diagnosis.roots.map((a,i)=>{
    const rows=a.rows.filter(r=>!appId||r.appId===appId);
    const bg=a.folders.filter(f=>!appId||f.startsWith('bg_'+appId+'_'));
    const sources=a.sources.filter(f=>!appId||f.appId===appId);
    const counts=`${rows.filter(r=>!r.problem).length} sesiones leídas · ${rows.filter(usable).length} con video · ${rows.filter(r=>r.problem).length} incidencias`;
    const coverage=`Índice: ${a.index} · Carpetas bg: ${bg.length} · Fuentes leídas: ${sources.length}`;
    const lines=rows.map(r=>{
      const date=r.stamp?asDate(r.stamp)+' · '+asTime(r.stamp):'Fecha desconocida';
      const info=r.problem||`${statusText[r.state]} · ${r.count} eventos`;
      const detail=`${r.indexed} en el índice · ${r.matched} asociadas${r.bom?' · BOM UTF-8':''}${r.differs?' · Fecha distinta al nombre':''}`;
      return {appId:r.appId,file:r.file,date,info,detail,source:r.timeSource==='daterecorded'?'daterecorded = '+r.rawTime:r.timeSource==='archivo'?'Fecha del nombre del archivo':''};
    });
    return {a,i,counts,coverage,lines,bg};
  });
}
function diagnostics(){
  if(!diagnosis) {modal('Diagnóstico de lectura','<p>No se pudo iniciar la lectura. Comprueba la compilación y revisa la terminal.</p>');return;}
  const options=new Map(games.map(g=>[g.id,g.name]));
  for(const a of diagnosis.roots) for(const r of a.rows) if(!options.has(r.appId)) options.set(r.appId,'App '+r.appId);
  modal('Diagnóstico de lectura',`<div class="audit">
    <small>Carpeta de Steam · ${diagnosis.manual?'selección manual':'detección automática'}</small>
    <code>${esc(diagnosis.steam||'Sin detectar')}</code>
    <small>Ubicación real de userdata</small>
    <code>${esc(diagnosis.effective||'Carpeta no disponible')}</code>
    ${diagnosis.manual?`<small>Ruta automática del backend</small><code>${esc(diagnosis.detected||'Sin detectar')}</code>`:''}
    ${automaticButton()}
    <div class="pair"><select aria-label="Juego a comprobar" id="inspectGame"><option value="">Todos los juegos</option>
    ${[...options].map(([id,name])=>`<option value="${esc(id)}" ${id===game?.id?'selected':''}>${esc(name)} · ${esc(id)}</option>`).join('')}</select>
    <small>${esc(zone)}</small></div>
    <div id="checks"></div><small id="copyStatus" role="status"></small>
    </div>`,'<button class="outline" data-act="copy">Copiar resumen sin rutas</button><button class="primary" data-act="retry">Volver a leer</button>');
  $('inspectGame').onchange=fillChecks;
  fillChecks();
}
function fillChecks(){
  const list=diagnosticRows($('inspectGame').value);
  $('copyStatus').textContent='';
  $('checks').innerHTML=list.map(({a,counts,coverage,lines,bg})=>`<section>
      <h3>${esc(profiles.find(p=>p.id===a.accountId)?.name||"Cuenta de Steam")} ${a.accountId===profile?.id?'· seleccionada':''}</h3>
      <code>${esc(a.root)}</code>${a.effective&&a.effective!==a.root?`<small>Ubicación real</small><code>${esc(a.effective)}</code>`:''}
      <p>${counts}</p><small>${esc(coverage)}</small>
      ${a.issues.map(w=>`<p class="warn">${esc(w)}</p>`).join('')}
      ${lines.length?lines.map(l=>`<div class="audit-row"><b>${esc(l.date)}</b><span>${esc(l.info)}</span>
      <code>${esc(l.file)}</code><small>${esc(l.source)} · ${esc(l.detail)}</small></div>`).join(''):'<small>No hay sesiones para esta selección.</small>'}
      ${bg.length?`<details><summary>Carpetas de video (${bg.length})</summary>${bg.map(f=>`<code>${esc(f)}</code><small>${esc(a.details?.find(d=>d.name===f)?.status||'')}</small>`).join('')}</details>`:''}
      ${a.other.length?`<details><summary>JSON sin reconocer en la cuenta (${a.other.length})</summary>${a.other.map(f=>`<code>${esc(f)}</code>`).join('')}</details>`:''}
    </section>`).join('')||'<p>No se encontraron carpetas gamerecordings. Revisa la instalación elegida y la cuenta activa en Steam.</p>';
}
async function copyChecks(){
  const id=$('inspectGame').value;
  const text=['Steam Highlights 0.4.11 · '+zone+' · App '+(id||'todas'),
    'Selección: '+(diagnosis.manual?'manual':'automática')+' · userdata '+(diagnosis.effective?'accesible':'no disponible'),
    'Carpetas de cuenta: '+diagnosis.roots.length,
    ...diagnosticRows(id).flatMap(({a,i,counts,coverage,lines,bg})=>[
      'Cuenta '+(i+1)+(a.accountId===profile?.id?' (seleccionada)':''),counts,coverage,
      ...bg.map(f=>a.details?.find(d=>d.name===f)?.status).filter(Boolean),
      'Otros JSON: '+a.other.length,...a.issues,
      ...lines.slice(0,20).map(l=>['App '+l.appId,l.date,l.info,l.detail,l.source].join(' | '))
    ])].join('\n');
  try {await navigator.clipboard.writeText(text);$('copyStatus').textContent='Resumen copiado sin nombres, IDs de cuenta ni rutas. Hasta 20 filas por cuenta.';}
  catch {const area=document.createElement('textarea');area.readOnly=true;area.value=text;
    $('copyStatus').replaceChildren('Copia con Ctrl+C',area);area.select();}
}
const pill=state=>`<span class="state ${state==='full'?'full':state==='partial'?'partial':'none'}"><i class="dot"></i>${statusText[state]}</span>`;
const numberOf=(n,unit)=>n+' '+(n===1?unit:unit==='sesión'?'sesiones':unit+'s');
const reportError=e=>String(e.message??e).split('Error: ').at(-1);
const empty=message=>`<p class="empty">${esc(message)}</p>`;
try {
  const saved=JSON.parse(localStorage.getItem(prefKey)??localStorage.getItem('steam-highlights.ui.settings.v2'));

  // Require explicit consent to close the app because the mockup defaulted to true.
  closeOnGame=Boolean(localStorage.getItem(prefKey)) && saved?.closeOnGame===true;
} catch {}

function identify(id,accountId) {
  game=games.find(g=>g.id===id);
  const list=eligible(id).sort((a,b)=>(latest(itemFor(b,id))?.stamp??'').localeCompare(latest(itemFor(a,id))?.stamp??''));
  profile=list.find(p=>p.id===accountId)??list.find(p=>p.id===remembered.get(id))??list[0];
  record=itemFor(profile,id);
  remembered.set(id,profile.id);
}
async function reload(keep=true) {
  if(loading || exporting) return;
  leaveReview();
  stopPreviews();
  busy(true);
  ++ticket;
  const prev=keep?game?.id:null, user=keep?profile?.id:null;
  const wasExports=keep && page==='exports';
  diagnosis=null;
  collections=null;
  $('games').replaceChildren(); $('users').replaceChildren();
  $('count').textContent=$('userCount').textContent='0';
  $('search').value=$('userSearch').value='';
  current=focused=game=record=profile=null;
  games=[];profiles=[];warnings=[];
  if(!keep){edits.clear();remembered.clear();}
  try {
    if(!api) throw Error('Abre AeroPreview con Electron desde la raíz del proyecto para consultar Steam.');
    const data=await api.catalog();
    pruneCards(data.games);
    refreshAfterBatch=false;
    warnings=data.warnings;
    diagnosis=data.diagnosis;
    collections=splitCatalog(data);
    selectCollection(wasExports,prev,user,wasExports?filter:'all');
  } catch(error) {warnings=[reportError(error)];}
  finally {try {render();} finally {busy(false);}}
}
function side() {
  const term=$('search').value.trim().toLowerCase();
  const list=games.filter(g=>g.name.toLowerCase().includes(term)||g.id.includes(term));
  $('count').textContent=list.length;
  $('games').innerHTML=list.map(g=>{
    const active=g.id===itemId(), count=eligible(g.id).length;
    const logo=g.id==='1422450'?icon('eye'):({'730':'CS2','1551360':'FH5','518790':'COTW'}[g.id]||esc(g.name.slice(0,3).toUpperCase()));
    return `<button data-act="game" data-id="${g.id}" class="game ${active?'chosen':''}" aria-pressed="${active}">
      <span class="cover">${g.steamIcon?`<img loading="lazy" src="${esc(g.steamIcon)}" alt="">`:''}<span>${logo}</span></span>
      <span><b>${esc(g.name)}</b><small>${numberOf(count,'usuario')}</small></span>${active?icon('next'):''}</button>`;
  }).join('')||'<small>Sin coincidencias</small>';
}
function userList(){
  const q=$('userSearch').value.trim().toLowerCase();
  const list=eligible(itemId()).filter(p=>p.name.toLowerCase().includes(q));
  $('userCount').textContent=list.length;
  $('users').innerHTML=list.map(p=>{
    const rows=p.library.filter(r=>itemId()==='all'||r.id===itemId());
    const n=rows.reduce((a,r)=>a+r.history.length,0), c=rows.reduce((a,r)=>a+r.clips.length,0);
    const active=p===profile;
    return `<button class="account ${active?'chosen':''}" data-act="account" data-id="${p.id}" title="${esc(p.name)}" aria-pressed="${active}">
      ${avatar(p)}<span><b>${esc(p.name)}</b><small>${numberOf(n,'sesión')} · ${numberOf(c,'clip')}</small></span>
      ${active?icon('check'):''}</button>`;
  }).join('')||'<small>Sin coincidencias</small>';
}
function navigate(next,mode='all') {
  if(next==='editor')disposePlayer();
  else leaveReview();
  ++ticket;
  resetHistory();
  page=next; filter=mode;
  if(next!=='editor'&&refreshAfterBatch)return reload();
  $('userSearch').value='';
  render();
  $('main').scrollTop=0;
}
function hero(){
  const s=latest(record);
  if(!s)return noVideo();
  return `<section class="hero"><img id="heroArt" src="${image(game)}" alt="">
    <div class="hero-tags"><span class="state">Última sesión grabada</span>${pill(s.state)}</div>
    <h1>${esc(game.name)}</h1>
    <div class="hero-meta"><span>${icon('calendar')}${asDate(s.stamp)} · ${asTime(s.stamp)}</span>
      <span>${icon('clock')}${fmt(s.durationMs)}</span><span>${icon('event')}${numberOf(s.count,'evento')}</span></div>
    <div class="line"><button class="primary" data-act="session" data-id="${s.id}">${icon('write')}Revisar sesión</button>
    <button class="outline" data-act="details">${icon('info')}Detalles</button></div>
  </section>`;
}
function historyTable(rows){
  if(!rows.length) return empty('Sin sesiones para esta selección.');
  return `<div class="panel"><div class="srow labels"><span>Fecha y hora</span><span>Duración</span><span>Eventos</span><span>Estado</span></div>
    ${rows.map(s=>`<button class="srow" data-act="session" data-id="${s.id}">
      <span class="date line"><i>${icon('calendar')}</i><span>${asDate(s.stamp)}<small>${asTime(s.stamp)} h</small></span></span>
      <span>${fmt(s.durationMs)}</span><span class="line">${icon('event')}${s.count}</span>${pill(s.state)}${icon('next')}</button>`).join('')}</div>`;
}
function catalog(id){
  return profile.library.filter(r=>id==='all'||r.id===id).flatMap(r=>
    r.clips.map(c=>({...c,game:games.find(g=>g.id===r.id)}))).sort((a,b)=>b.modified-a.modified);
}
const clipName=c=>Object.hasOwn(labels,c.kind)?labels[c.kind]+' · '+new Date(c.modified).toLocaleTimeString('es-CL'):c.name;
function clipCards(list) {
  if(!list.length) return empty('Todavía no hay MP4 en la carpeta de esta selección.');
  return list.map(c=>{
    const card=`<button class="clip" data-act="clip" data-id="${c.id}">
    <span class="poster"><img data-card="${c.game.id}" loading="lazy" src="${cardImage(c.game)||'assets/city.svg'}" alt=""><span class="circle">${icon('play')}</span>
    ${c.durationMs?`<time>${fmt(c.durationMs)}</time>`:''}</span><span class="caption">${esc(clipName(c))}
    <small>${esc(c.game.name)} · ${new Date(c.modified).toLocaleDateString('es-CL')} · MP4</small></span></button>`;
    return shareCard(c,card);
  }).join('');
}
function home(){
  // Show the selected account and game history in descending UTC order.
  const featured=latest(record);
  if(!featured)return noVideo();
  return `<div class="libraryView">${hero()}${historySection()}
    <div class="exportsFoot">¿Buscas tus clips exportados?
      <button type="button" class="link" data-act="byGame">Haz clic aquí ${icon('next')}</button>
    </div></div>`;
}
function render(){
  disconnectGallery();
  stopPreviews();
  const notices=warnings.map(w=>`<p class="note">${esc(w)}</p>`).join('');
  document.querySelectorAll('nav button').forEach(b=>{
    b.disabled=!collections;
    b.classList.toggle('active',b.dataset.act===(page==='exports'?'exports':'home'));
  });
  document.querySelector('.account-panel').hidden=!game;
  document.querySelector('.layout').classList.toggle('no-accounts',!game);
  side();
  if(!game){
    $('users').replaceChildren();
    $('main').innerHTML=notices+(page==='exports'?'<h1>Clips exportados</h1>'+empty('Todavía no hay clips exportados.'):(api?noVideo():''));
    return;
  }
  userList();
  $('main').innerHTML=notices+({home,exports:exportsPage,editor})[page]();
  if(page==='editor')redrawEditor();
  if(page==='home'||page==='exports')startPreviews();
  if(page==='exports')wireGallery();
}


async function review(){
  if(!current||exporting)return;
  const picked=[...current.picked];
  const rows=picked.length?current.events.filter(e=>current.picked.has(e.id)):[focused];
  if(!rows.length||rows.some(e=>!e?.ok))return;
  const token=ticket;
  $('inlineMedia')?.pause();
  const requests=rows.map(request);
  const cuts=await api.previewMany(requests);
  if(token!==ticket||$('dialog').open||picked.length!==current.picked.size||
     picked.some(id=>!current.picked.has(id)))return;
  plan=requests;
  const multi=plan.length>1;
  const folder='Vídeos / Steam Highlights / '+profile.id+' / '+game.id;
  const hidden=rows.filter(e=>e.kind!=='manual'&&kind!=='all'&&kind!==e.kind).length;
  const details=rows.map((e,i)=>{
    const cut=cuts[i];
    return `<div class="row"><div><b>${esc(eventName(e))} · ${fmt(e.timeMs)}</b>
      <small>${fmt(cut.start)} – ${fmt(cut.end)}${cut.trimmed?' · Ajustado':''}</small></div>
      <b>${decimal(cut.length)}</b></div>`;
  }).join('');
  modal(multi?`Exportar ${plan.length} clips`:'Exportar clip',`<h3>${esc(game.name)} · ${esc(profile.name)}</h3>
    ${hidden?`<p class="warn">La selección incluye ${numberOf(hidden,'clip')} fuera del filtro actual.</p>`:''}
    <div class="batchDetails">${details}</div>
    ${multi?'<p class="note">Se guardará un MP4 por clip. Los archivos de lote existentes se omitirán.</p>':''}
    <p class="note">Destino · ${folder}</p>`,
    `<button class="primary" data-act="saveClips">Crear ${multi?plan.length+' ':''}MP4</button>`);
}
function exportProgress(done,total){
  if(!exporting||total!==exporting.total||done<0||done>total)return;
  $('exportLabel').textContent='Exportando... '+Math.min(done+1,total)+' de '+total;
  const bar=$('batchProgress');
  bar.setAttribute('aria-valuemax',total);
  bar.setAttribute('aria-valuenow',done);
  bar.style.setProperty('--done',done/total);
  bar.style.setProperty('--start',100*done/total+'%');
}

function setExportActivity(total){
  exporting=total?{total}:null;
  const panel=$('exportActivity'),img=panel.querySelector('img');
  if(total){
    img.src='assets/aero-export.svg';
    exportProgress(0,total);
  }else{
    img.removeAttribute('src');
    $('exportLabel').textContent='';
  }
  panel.hidden=!total;
  if($('exportCut'))$('exportCut').disabled=!!total||preparing;
  document.querySelector('[data-act="refresh"]').disabled=!!total;
}

// Both tabs share the game record. The first MP4 adds the account
// and game to Exports without scanning Steam again.
function updateClips(owner,title,entry,clips){
  entry.clips=clips;
  const gallery=collections.exports;
  if(!gallery.games.some(g=>g.id===title.id)){
    gallery.games.push(title);
    gallery.games.sort((a,b)=>a.name.localeCompare(b.name,'es'));
  }
  let account=gallery.profiles.find(p=>p.id===owner.id);
  if(!account){
    account={...owner,library:[]};
    gallery.profiles.push(account);
  }
  if(!itemFor(account,title.id))account.library.push(entry);
  if(page==='exports'&&!loading&&!$('dialog').open&&!shareSelection().length){
    if(!game)selectCollection(true,title.id,owner.id,title.id);
    const top=$('main').scrollTop;
    render();
    $('main').scrollTop=top;
  }else if(game)userList();
}

async function saveClips(){
  if(exporting||!plan.length)return;
  const batch=plan,session=current,owner=profile,title=game,entry=record;
  const token=ticket,originalPicks=new Set(session.picked),video=$('inlineMedia');
  const margins=new Map(batch.map(r=>[r.id,edits.get(r.id)]));
  plan=[];
  $('dialog').close();
  setExportActivity(batch.length);
  let response;
  try {response=await api.save(batch);}
  catch(error){
    if($('dialog').open||session!==current)notify(reportError(error));
    else modal('No se completó la exportación','<p>'+esc(reportError(error))+'</p>');
    return;
  }finally{setExportActivity(0);}
  const {results,clips}=response;
  const saved=results.filter(r=>r.status==='exported').length;
  const skipped=results.filter(r=>r.status==='exists').length;
  const failed=results.filter(r=>!r.ok);
  const unchanged=session===current&&ticket===token&&!loading&&!preparing&&!$('dialog').open&&
    originalPicks.size===session.picked.size&&[...originalPicks].every(id=>session.picked.has(id))&&
    batch.every(r=>margins.get(r.id)===edits.get(r.id))&&
    video===$('inlineMedia')&&(!video||video.paused);
  // Keep edits and selections made after the batch started.
  if(unchanged){
    for(const r of results)if(r.ok){
      session.picked.delete(r.id);
      if(r.status==='exported')edits.delete(r.id);
    }
    syncPicks();
  }
  if(clips?.length)updateClips(owner,title,entry,clips);
  else if(saved||skipped)refreshAfterBatch=true;
  const summary='Guardados · '+saved+'   Existentes · '+skipped+'   Fallidos · '+failed.length;
  if(failed.length){
    if(!unchanged)return notify(summary);
    const reasons=[...new Set(failed.map(r=>r.reason))];
    modal('Exportación incompleta','<p>'+summary+'</p>'+
      reasons.map(reason=>'<p>'+esc(reason)+'</p>').join('')+
      (batch.length>1?'<p class="note">Quedan marcados solo los clips que fallaron.</p>':''));
    return;
  }
  if(unchanged&&clips?.length)switchTab(true,title.id);
  if(skipped&&unchanged)modal('Exportación finalizada','<p>'+summary+'</p>'+
    '<p class="note">Los MP4 existentes se conservaron. Para guardar otra versión de un evento, expórtalo individualmente.</p>');
  else notify(skipped?summary:saved===1?'MP4 guardado en Vídeos / Steam Highlights.':saved+' clips guardados en Vídeos / Steam Highlights.');
}

function settings(){
  const toggle=(id,checked,title,help)=>`<label class="auto-close"><span><b>${title}</b>
    <small id="${id}Hint">${help}</small></span>
    <input aria-describedby="${id}Hint" role="switch" type="checkbox" id="${id}" ${checked?'checked':''} ${windows?'':'disabled'}></label>`;
  modal('Configuración',`${appearanceSettings()}
    <h3>Datos de Steam</h3>
    <small>${diagnosis?.manual?'Carpeta guardada':'Detección automática'} · ${esc(diagnosis?.steam||'Sin detectar')}</small>
    <button class="outline diagnose" data-act="diagnostics">${icon("info")}Diagnóstico de lectura</button>
    <h3>Al iniciar un juego</h3>
    ${toggle('closeOnGame',closeOnGame,'Cerrar la ventana automáticamente','Cierra Steam Highlights al detectar que Steam inició un juego. Si hay una exportación en curso, la ventana se mantendrá abierta.')}
    <h3>Al iniciar Windows</h3>
    ${toggle('login',login,'Abrir Steam Highlights','Abre la biblioteca al iniciar sesión en Windows.')}
    ${windows?'':'<small>Las opciones de inicio están disponibles en Electron para Windows.</small>'}
    <p id="error" role="alert"></p>`,
    '<button data-act="save" class="primary">Aplicar</button>');
  const performanceToggle=$('performanceMode');
  performanceToggle.checked=visualPreferences.enabled;
  $('coverStyle').value=visualPreferences.preferred;
  performanceToggle.onchange=()=>{$('coverRow').hidden=performanceToggle.checked;};
  performanceToggle.onchange();
  for(const id of ['glassColor','glassOpacity','material'])$(id).oninput=previewTint;
  previewTint();
}
async function saveSettings(){
  const close=$('closeOnGame').checked,startup=$('login').checked,material=$('material').value;
  const saveButton=$('dialog').querySelector('[data-act="save"]');
  saveButton.disabled=true;
  try {
    if(windows && login!==startup) login=await api.login(startup);
    if(windows && close!==closeOnGame) await api.monitor(close);
    closeOnGame=close;
    glass=readTint();tint(glass);
    localStorage.setItem(glassKey,JSON.stringify(glass));
    preferredMode=material;
    localStorage.setItem(prefKey,JSON.stringify({closeOnGame}));
    localStorage.setItem('steam-highlights.material',material);
    const coverChanged=visualPreferences.save($('performanceMode').checked,$('coverStyle').value);
    await showMaterial(material);
    $('dialog').close();
    if(coverChanged&&$('heroArt'))render();

    notify(activeMode===material?'Preferencias guardadas.':'Material no disponible. Se aplicó el fondo sólido.');
  } catch(error){if($('error')) $('error').textContent=reportError(error);}
  finally {saveButton.disabled=false;}
}

function showVideo(name,url) {
  modal(name,'<video controls playsinline preload="metadata"></video><small id="videoError"></small>','');
  const video=$('dialog').querySelector('video');
  video.onerror=()=>{if($('videoError'))$('videoError').textContent='No se pudo reproducir este archivo o formato.';};
  video.src=url;
}
$('dialog').addEventListener('close',()=>{
  if($('dialog').open)return;
  closeShare();
  tint(glass);
  releaseVideo($('dialog').querySelector('video'));
  $('dialog').replaceChildren();
});
const actions={
  share:({id})=>shareOptions(id),
  clipMore:({id})=>clipMenu(id),
  clipTask:({task,id})=>runClipAction(task,id),
  destination:({network})=>openDestination(network),
  moreClips:appendClips,
  clearExport:clearExportSelection,
  home:()=>switchTab(false),
  refresh:()=>reload(),
  automatic:async()=>{await api.automatic();$('dialog').close();await reload(false);notify('Detección automática activada.');},
  game:({id})=>{
    if(page==='exports'&&filter===id)return switchTab(true);
    identify(id,remembered.get(id));
    if(page==='exports')navigate('exports',id);else navigate('home');
  },
  account:({id})=>{
    const selected=profiles.find(p=>p.id===id);
    if(profile===selected||!selected)return;
    identify(itemFor(selected,game.id)?game.id:selected.library[0].id,id);
    if(page==='exports')navigate('exports',filter);else navigate('home');
  },
  session:({id})=>openSession(id),
  filters:openFilters,applyFilters,resetFilters:()=>fillFilters(defaultFilters()),
  details:()=>modal(game.name,`<div class="row">Cuenta<b>${esc(profile.name)}</b></div>
    <div class="row">Steam App ID<b>${game.id}</b></div><div class="row">Sesiones<b>${record.history.length}</b></div>
    <div class="row">MP4<b>${record.clips.length}</b></div><p class="note">Vídeos / Steam Highlights / ${profile.id} / ${game.id}</p>`,''),
  byGame:()=>switchTab(true,game.id),
  exports:()=>switchTab(true),
  clip:async({id})=>{
    const c=catalog('all').find(x=>x.id===id);
    if(c) showVideo(clipName(c),await api.movie(id));
  },
  refreshFromDialog:()=>{$('dialog').close();return reload();},
  help:guide,diagnostics,copy:copyChecks,
  retry:async()=>{const check=!!$('checks');$('dialog').close();await reload();if(check)diagnostics();},
  close:()=>$('dialog').close(),
  settings,save:saveSettings,compare,
  defaultTint:()=>{$('glassColor').value=glassDefault.color;$('glassOpacity').value=glassDefault.opacity;previewTint();},
  focus:({id})=>pickEvent(id),
  adjust:({key,by})=>editPadding(key,Number(by)),
  reset:()=>{edits.delete(focused.id);reloadAdjusted();},
  clearPicks:()=>{current.picked.clear();syncPicks();},
  one:review,saveClips,playEvent:()=>playEvent()
};
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-act]');
  if(!button||loading||measuring)return;
  if(exporting&&(['automatic','compare','retry','refreshFromDialog'].includes(button.dataset.act)||
    button.dataset.task==='trash')){
    notify('Esta acción estará disponible al terminar la exportación.');
    return;
  }
  if(preparing){notify('Espera a que termine la preparación del video.');return;}
  try {await actions[button.dataset.act]?.(button.dataset);}
  catch(error){modal('No se pudo completar la operación',`<p>${esc(reportError(error))}</p>`,'');}
});
$('search').oninput=()=>{if(game)side();};
$('userSearch').oninput=()=>{if(game)userList();};
$('main').addEventListener('change',({target})=>{
  if(loading||preparing)return;
  if(target.hasAttribute('data-share-id'))return updateShareSelection();
  if(target.hasAttribute('data-pick'))return togglePick(target);
  if(target.id==='infiniteClips')return setInfinite(target.checked);
  if(target.id==='kind'||target.id==='showMissing'){
    kind=$('kind').value;
    includeMissing=$('showMissing').checked;
    const choices=visible();
    if(!choices.includes(focused)&&focused.kind!=='manual')focused=choices.find(e=>e.ok)||choices[0]||initialPoint();
    redrawEditor();
  }
});
function initWheel(){
  const rail=$('games');
  rail.addEventListener('wheel',event=>{
    const max=rail.scrollHeight-rail.clientHeight;
    if(max<1||!event.deltaY||event.ctrlKey)return;
    if(event.deltaY>0&&rail.scrollTop>=max-1){event.preventDefault();rail.scrollTop=0;}
    else if(event.deltaY<0&&rail.scrollTop<=0){event.preventDefault();rail.scrollTop=max;}
  },{passive:false});
  rail.addEventListener('keydown',event=>{
    if(!['ArrowUp','ArrowDown'].includes(event.key))return;
    const items=[...rail.querySelectorAll('button')];
    if(!items.length)return;
    event.preventDefault();
    items[(items.indexOf(event.target)+(event.key==='ArrowUp'?-1:1)+items.length)%items.length].focus();
  });
}
initWheel();
function setMaximized(value){
  const b=$('winSize');
  b.innerHTML=icon(value?'restore':'maximize');
  b.title=value?'Restaurar':'Maximizar';
  b.setAttribute('aria-label',b.title);
}
if(api?.customBar){
  document.body.classList.add('customBar');
  $('windowBar').hidden=false;
  $('winMin').onclick=()=>api.minimize();
  $('winSize').onclick=()=>api.toggleSize();
  $('winClose').onclick=()=>api.close();
  api.onSize(setMaximized);
}
document.addEventListener('error',event=>{
  const img=event.target;
  if(img.matches?.('.photo img,.game .cover img'))img.remove();
  else if(img.matches?.('#heroArt,.poster img,#stage>img')&&/^(data|blob):/.test(img.src))img.src='assets/city.svg';
},true);
let refreshingProfiles=false;
window.addEventListener('focus',async()=>{
  if(!api?.profiles||!collections||loading||refreshingProfiles)return;
  const source=collections;
  refreshingProfiles=true;
  try{
    const rows=await api.profiles();
    if(source!==collections)return;
    let changed=false;
    for(const row of rows)for(const data of [source.library,source.exports]){
      const p=data.profiles.find(x=>x.id===row.id);
      if(p&&(p.name!==row.name||p.photo!==row.photo)){
        p.name=row.name;p.photo=row.photo;changed=true;
      }
    }
    if(changed&&profile){
      userList();
    }
  }catch{/* Se mantiene el último perfil local. */}
  finally{refreshingProfiles=false;}
});
async function init(){
  document.querySelector("header").inert=true;
  document.querySelector(".layout").inert=true;
  if(api){
    api.onTrim(trimPreviews);
    document.addEventListener('visibilitychange',resumePreviews);
    api.onProgress(exportProgress);
    api.onBusy(()=>notify('La ventana se mantendrá abierta hasta terminar la operación.'));
    api.onGame(()=>{
      if(!closeOnGame||exporting||measuring||preparing)return;
      if($('dialog').open||edits.size||current?.picked.size){
        notify('Se detectó un juego. Se conservó la ventana por tener cambios o un diálogo abierto.');
      } else void api.close();
    });
    try {
      const state=await api.windows();
      ({windows,login}=state);
      if(api.customBar)setMaximized(state.maximized);
      if(windows && closeOnGame)await api.monitor(true);
    } catch { notify('No se pudo consultar la configuración de Windows.'); }
  }
  await reload(false);
}
void init();
