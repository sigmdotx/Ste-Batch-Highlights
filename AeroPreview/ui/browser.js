'use strict';

let collections=null, historyFilters;
const stills=new Map();
function releaseStill(key){
  URL.revokeObjectURL(stills.get(key).src);
  stills.delete(key);
}
function splitCatalog(data){
  // Require a recording on the selected account. Exported MP4 files remain independent.
  const known=visibleCatalog(data);
  function subset(source,accept){
    const seen=new Set();
    const profiles=source.profiles.map((p,i)=>{
      const library=p.library.filter(accept);
      for(const g of library)seen.add(g.id);
      return {...p,library,avatar:['cat','planet','peaks'][i%3]};
    }).filter(p=>p.library.length);
    const games=source.games.filter(g=>seen.has(g.id)).sort((a,b)=>a.name.localeCompare(b.name,'es'));
    return {games,profiles};
  }
  for(const key of stills.keys())releaseStill(key);
  clipImages.clear();
  return {library:subset(known,r=>r.history.some(usable)),exports:subset(data,r=>r.clips.length>0)};
}
function selectCollection(exported,previous,account,mode){
  page=exported?'exports':'home';
  ({profiles,games}=collections[exported?'exports':'library']);
  game=record=profile=null;
  resetHistory();
  filter=exported&&games.some(g=>g.id===mode)?mode:'all';
  let recent;
  for(const p of profiles)for(const r of p.library){
    r.history.sort((a,b)=>b.stamp.localeCompare(a.stamp));
    const key=exported?r.clips[0].modified:latest(r).stamp;
    if(!recent||key>recent.key)recent={key,game:r.id,user:p.id};
  }
  if(!recent)return;
  const retained=games.some(g=>g.id===previous);
  identify(retained?previous:recent.game,retained?account:recent.user);
  if(exported&&filter!=='all')identify(filter,profile.id);
}
function switchTab(exported,mode='all'){
  if(!collections)return;
  const user=profile?.id;
  const previous=game?.id;
  selectCollection(exported,previous,user,mode);
  $('search').value='';
  navigate(page,filter);
}


const defaultFilters=()=>({states:['full','partial'],start:'',end:'',range:false,sort:'new'});
function resetHistory(){historyFilters=defaultFilters();}
function localDay(stamp){
  const d=localDate(stamp);
  if(!d)return '';
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function matchesHistory(row,f){
  if(!f.states.includes(row.state))return false;
  const day=localDay(row.stamp);
  return f.range?day>=f.start&&day<=f.end:!f.start||day===f.start;
}
function historySection(){
  const f=historyFilters;
  const rows=record.history.filter(s=>matchesHistory(s,f))
    .sort((a,b)=>(f.sort==='new'?-1:1)*a.stamp.localeCompare(b.stamp));
  const active=JSON.stringify(f)!==JSON.stringify(defaultFilters());
  return `<section id="historyBlock">
    <div class="bar"><h2>${icon('history')}Historial de sesiones</h2>
      <div class="line">
        <button class="square funnel ${active?'changed':''}" data-act="filters" title="Filtrar sesiones" aria-label="Filtrar sesiones" aria-haspopup="dialog">${icon('funnel')}</button>
      </div>
    </div>${rows.length?historyTable(rows):empty(active?'No hay sesiones que coincidan con los filtros.':'No hay otras grabaciones. Puedes incluir las sesiones sin video en el filtro.')}</section>`;
}
function openFilters(){
  modal('Filtrar sesiones','<div id="filterBody"></div>',
    '<button class="link" data-act="resetFilters">Restablecer</button><button class="primary" data-act="applyFilters">Aplicar filtros</button>');
  fillFilters(historyFilters);
}
function fillFilters(f){
  const checked=b=>b?'checked':'';
  $('filterBody').innerHTML=`<fieldset><legend>Fechas</legend>
    <label class="checkLine"><input type="checkbox" id="rangeDates" ${checked(f.range)}>Usar rango de fechas</label>
    <div class="dateFields">
      <label><span id="fromLabel"></span><input type="date" id="dateFrom" value="${f.start}"></label>
      <label id="toLabel">Hasta<input type="date" id="dateTo" value="${f.end}"></label>
    </div></fieldset>
    <fieldset><legend>Filtro</legend><div class="stateGrid">
      ${Object.entries(statusText).map(([key,label])=>`<label class="checkLine"><input type="checkbox" name="sessionState" value="${key}" ${checked(f.states.includes(key))}>${key==='full'?'Grabación completa':label}</label>`).join('')}
    </div></fieldset>
    <label class="sortRow">Orden<select id="sortSessions">
      <option value="new">Más recientes primero</option><option value="old">Más antiguas primero</option>
    </select></label><div id="filterError" role="alert"></div>`;
  $('sortSessions').value=f.sort;
  function range(){
    const on=$('rangeDates').checked;
    $('fromLabel').textContent=on?'Desde':'Fecha';
    $('toLabel').hidden=!on;
    $('dateTo').disabled=!on;
  }
  $('filterBody').oninput=()=>{$('filterError').textContent='';};
  $('rangeDates').onchange=range;
  range();
}
function applyFilters(){
  const states=[...$('filterBody').querySelectorAll('input[name=sessionState]:checked')].map(el=>el.value);
  const start=$('dateFrom').value,range=$('rangeDates').checked,end=range?$('dateTo').value:'';
  let message='';
  if(!states.length)message='Selecciona al menos un estado.';
  else if(range&&(!start||!end))message='Selecciona ambas fechas del rango.';
  else if(range&&start>end)message='La fecha de inicio debe ser anterior o igual a la fecha final.';
  if(message){$('filterError').textContent=message;return;}
  historyFilters={states,start,end,range,sort:$('sortSessions').value};
  $('dialog').close();
  $('historyBlock').outerHTML=historySection();
  document.querySelector('[data-act="filters"]')?.focus({preventScroll:true});
}
