'use strict';

let sharePanel;

function shareCard(clip, card) {
  const title = esc(clipName(clip));
  return `<div class="shareCard">${card}
    <label class="shareCheck"><input type="checkbox" data-share-id="${clip.id}" aria-label="Seleccionar ${title}"></label>
    <button class="clipMore" data-act="clipMore" data-id="${clip.id}" title="Acciones del clip" aria-label="Acciones de ${title}" aria-haspopup="dialog">${icon('more')}</button>
  </div>`;
}

function shareSelection() {
  return [...document.querySelectorAll('[data-share-id]:checked')].map(el => el.dataset.shareId);
}

const pageSize=12;
let infinite=true,exportRows=[],shown=0,galleryObserver,shareIds=[],clipBusy=false;
try{infinite=localStorage.getItem('clips.infinite')!=='false';}catch{}

function exportsPage(){
  exportRows=catalog(filter);
  shown=Math.min(exportRows.length,pageSize);
  return `<div class="pair galleryHead"><h1>Clips exportados</h1>
    <button class="primary" id="sharePicked" data-act="share" disabled>${icon('share')}Compartir</button></div>
    <div class="galleryBar">
      <div class="line" id="clipActions" hidden>
        <span id="pickedTotal" role="status"></span>
        <button data-act="clipTask" data-task="reveal">${icon('folder')}Mostrar ubicación</button>
        <button data-act="clipTask" data-task="trash" class="danger">${icon('trash')}Eliminar</button>
        <button class="link" data-act="clearExport">Deseleccionar</button>
      </div>
      <label class="line"><input id="infiniteClips" type="checkbox" ${infinite?'checked':''}>Desplazamiento infinito</label>
    </div>
    <div id="exportGrid" class="cards">${clipCards(exportRows.slice(0,shown))}</div>
    <div class="galleryEnd" id="galleryEnd" ${shown===exportRows.length?'hidden':''}>
      <button class="outline" data-act="moreClips">Cargar más clips</button>
    </div>`;
}
function disconnectGallery(){
  galleryObserver?.disconnect();
  galleryObserver=null;
  exportRows=[];
  shown=0;
}
function setInfinite(checked){
  infinite=checked;
  try{localStorage.setItem('clips.infinite',String(checked));}catch{}
  wireGallery();
}
function wireGallery(){
  observeCards(games);
  galleryObserver?.disconnect();
  const end=$('galleryEnd');
  if(!end||end.hidden||!infinite)return;
  const observer=galleryObserver=new IntersectionObserver(entries=>{
    if(infinite&&end.isConnected&&observer===galleryObserver&&entries.some(e=>e.isIntersecting))
      appendClips();
  },{rootMargin:'150px'});
  observer.observe(end);
}
function appendClips(){
  if(shown>=exportRows.length)return;
  const next=exportRows.slice(shown,shown+pageSize);
  const grid=$('exportGrid');
  grid.insertAdjacentHTML('beforeend',clipCards(next));
  for(const card of Array.from(grid.children).slice(shown))clipObserver?.observe(card.querySelector('.clip'));
  shown+=next.length;
  $('galleryEnd').hidden=shown===exportRows.length;
  wireGallery();
}
function updateShareSelection(){
  const n=shareSelection().length;
  $('sharePicked').disabled=!n;
  $('sharePicked').innerHTML=icon('share')+(n?'Compartir ('+n+')':'Compartir');
  $('clipActions').hidden=!n;
  $('pickedTotal').textContent=numberOf(n,'clip');
  $('exportGrid').classList.toggle('bulk',n>1);
}
function clearExportSelection(){
  document.querySelectorAll('[data-share-id]:checked').forEach(el=>el.checked=false);
  updateShareSelection();
}
function clipMenu(id){
  const clip=exportRows.find(row=>row.id===id);
  if(!clip)return;
  modal('Acciones del clip',`<h3>${esc(clipName(clip))}</h3>
    <div class="actionList">
      <button data-act="share" data-id="${id}">${icon('share')}Compartir</button>
      <button data-act="clipTask" data-task="reveal" data-id="${id}">${icon('folder')}Mostrar ubicación</button>
      <button class="danger" data-act="clipTask" data-task="trash" data-id="${id}">${icon('trash')}Mover a la papelera</button>
    </div>`);
}
function shareOptions(id){
  shareIds=id?[id]:shareSelection();
  if(!shareIds.length)return;
  if(shareIds.length>100)return notify('Selecciona hasta 100 clips a la vez.');
  const sites=[['youtube','YouTube'],['tiktok','TikTok'],['instagram','Instagram'],['facebook','Facebook'],['x','X (Twitter)']];
  modal('Compartir '+numberOf(shareIds.length,'clip'),`<button class="lanChoice" data-act="destination" data-network="lan">
    ${icon('share')} <span>Compartir por LAN<small>Acceso por QR con autorización</small></span>${icon('next')}</button>
    <h3>Redes sociales</h3>
    <p>Se abrirán la plataforma y las carpetas de los clips. Adjunta los MP4 y confirma la publicación en tu cuenta.</p>
    <div class="socialSites">${sites.map(([key,label])=>`<button class="outline" data-act="destination" data-network="${key}">${label} ↗</button>`).join('')}</div>`);
}
async function openDestination(network){
  if(network==='lan')return openShare(shareIds);
  await runClipAction('social',null,network);
}
async function runClipAction(action,id,network){
  if(clipBusy)return;
  const ids=network?shareIds:id?[id]:shareSelection();
  if(!ids.length)return;
  if(ids.length>100)return notify('Selecciona hasta 100 clips a la vez.');
  clipBusy=true;
  try{
    const result=await api.clipAction({action,ids,network});
    if(result.cancelled)return;
    $('dialog').close();
    if(action==='trash'){
      await reload();
      if(result.failed.length)modal('Eliminación incompleta',`<p>Se movieron ${result.removed} clips a la papelera. Revisa los ${result.failed.length} restantes.</p>`);
      else notify('En la papelera · '+numberOf(result.removed,'clip'));
    }
  }finally{clipBusy=false;}
}


function closeShare() {
  if (!sharePanel) return;
  clearTimeout(sharePanel.timer);
  sharePanel = null;
  void api.shareStop().catch(()=>console.warn('[Compartir] No se pudo detener el servidor.'));
}

async function openShare(ids) {
  if (ids.length > 100) return notify('Selecciona hasta 100 clips por sesión.');
  modal('Compartir por LAN', '<section id="lan"><p>Buscando redes privadas…</p></section>');
  const panel = sharePanel = $('lan');
  const live = () => panel === sharePanel && panel.isConnected && $('dialog').open;
  const footer = $('dialog').querySelector('.foot button');
  const fail = error => {
    if (!live()) return;
    closeShare();
    panel.textContent = reportError(error);
    footer.textContent = 'Cerrar';
  };

  async function poll() {
    const status = await api.shareStatus();
    if (!live()) return;
    if (!status) return fail('La sesión terminó. Vuelve a compartir para generar otro enlace.');
    const { ip, code, approved, progress } = status;
    const pending = ip && !approved;
    $('lanPeer').textContent = approved ? 'Autorizado · ' + ip : pending ? 'Solicitud de ' + ip : 'Esperando al celular…';
    $('lanPair').hidden = !pending;
    $('lanCode').textContent = pending ? code : '';
    $('lanTransfer').textContent = progress == null ? '' : 'Enviando MP4 · ' + progress + ' %';
    panel.timer = setTimeout(() => poll().catch(fail), 800);
  }

  async function start(address) {
    panel.innerHTML = '<p>Preparando clips…</p>';
    const info = await api.shareStart({ address, ids });
    if (!live()) return;
    if (!info) return fail('Se canceló la sesión.');
    footer.textContent = 'Dejar de compartir';
    panel.innerHTML = `<div class="lanPanel">
      <img id="lanQR" src="${esc(info.image)}" alt="Código QR del enlace local">
      <div><strong class="mint">${numberOf(ids.length,'clip')} · ${(info.bytes/1048576).toFixed(1)} MB</strong>
        <h2>Escanea el QR</h2>
        <p>Conecta el celular a la misma red y pulsa <b>Solicitar acceso</b>. Compara el código antes de permitir la conexión.</p>
        <small>Solo en redes de confianza. HTTP sin cifrar.</small>
      </div></div>
      <label for="lanURL">Enlace local con IP y puerto</label>
      <div class="line"><input readonly id="lanURL" value="${esc(info.url)}">
      <button class="outline" id="copyLAN">Copiar enlace</button></div>
      <div class="lanStatus" role="status"><b id="lanPeer"></b><span id="lanTransfer"></span>
      <div id="lanPair" hidden><strong id="lanCode"></strong>
        <button class="outline" id="lanReject">Rechazar</button><button class="primary" id="lanAllow">Permitir</button>
      </div></div>
      <small>Un dispositivo por sesión. Al cerrar se interrumpen las transferencias. El enlace vence tras 10 minutos de inactividad.</small>`;
    $('copyLAN').onclick = async event => {
      const button = event.currentTarget;
      try {
        await navigator.clipboard.writeText(info.url);
        button.textContent = 'Copiado';
      } catch {
        if (live()) { $('lanURL').select(); button.textContent = 'Usa Ctrl+C'; }
      }
    };
    const decide = allow => api.shareDecide({ code: $('lanCode').textContent, allow }).catch(fail);
    $('lanAllow').onclick = () => decide(true);
    $('lanReject').onclick = () => decide(false);
    await poll();
  }

  try {
    const networks = await api.shareNetworks();
    if (!live()) return;
    if (!networks.length) return fail('No hay una IPv4 privada disponible. Conecta el PC por Wi-Fi o Ethernet e inténtalo de nuevo.');
    if (networks.length === 1) return await start(networks[0].address);
    panel.innerHTML = `<p>Elige la red privada que compartes con el celular. La conexión HTTP no se cifra.</p>
      ${networks.map(n => `<button class="outline" data-address="${esc(n.address)}">${esc(n.name)} · ${esc(n.address)}</button>`).join('')}`;
    for (const button of panel.querySelectorAll('button')) {
      button.onclick = () => start(button.dataset.address).catch(fail);
    }
  } catch (error) { fail(error); }
}
