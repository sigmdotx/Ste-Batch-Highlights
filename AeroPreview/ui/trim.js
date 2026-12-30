'use strict';

// Express event times and bounds on the session clock.
// Display whole seconds while preserving the last available millisecond at the boundary.
function trimWindow(event,ranges){
  const t=event.timeMs;
  const [lo,hi]=event.bounds??ranges.find(([a,b])=>a<=t&&t<b)??[t,t+1];
  const long=(event.spanMs||0)>=60000;
  const end=t+(long?0:event.spanMs||0);
  const length=Math.min(60000,hi-lo);
  const start=Math.max(lo,Math.min(hi-length,long?t:t-Math.floor((length-(end-t))/2)));
  return {start,length,t,end,long,beforeMs:t-start,afterMs:start+length-end};
}

function clipMargins(window,values){
  return {
    beforeMs:Math.max(0,Math.min(window.beforeMs,values.beforeMs)),
    afterMs:Math.max(1,Math.min(window.afterMs,values.afterMs))
  };
}

function trimState(e){
  const span=trimWindow(e,current.ranges);
  const values=edits.get(e.id)??(span.long?{beforeMs:0,afterMs:60000}:defaults);
  return {span,values:clipMargins(span,values)};
}

function step(key,title,span,values){
  const limit=Math.ceil(span[key]/1000),min=key==='beforeMs'?0:1;
  return `<div class="marginField">${title}<span class="step">
    <button aria-label="Reducir ${title}" data-act="adjust" data-key="${key}" data-by="-1">−</button>
    <input type="text" role="spinbutton" inputmode="numeric" autocomplete="off" maxlength="2"
      aria-label="Segundos ${title}" aria-valuemin="${min}" aria-valuemax="${limit}"
      data-margin="${key}" value="${Math.ceil(values[key]/1000)}"><small>s</small>
    <button aria-label="Aumentar ${title}" data-act="adjust" data-key="${key}" data-by="1">+</button>
  </span></div>`;
}

function trimPanel(e,cut){
  const {span,values}=trimState(e);
  const percent=time=>100*(time-span.start)/span.length;
  const handle=(key,label)=>`<button class="grip" data-edge="${key}" role="slider"
    aria-label="${label}" aria-valuemin="${key==='beforeMs'?0:1}" aria-valuemax="${Math.ceil(span[key]/1000)}"></button>`;
  return `<div class="pair"><h3>${e.kind==='manual'?'Recorte manual':'Recorte del evento'}</h3>
      <button class="link" data-act="reset">Restablecer</button></div>
    <div class="fields">${step('beforeMs','Antes',span,values)}${step('afterMs','Después',span,values)}</div>
    <div class="trimScale"><time>${fmt(span.start)}</time><span>Ventana · ${decimal(span.length)}</span><time>${fmt(span.start+span.length)}</time></div>
    <div class="cutRange" id="cutRange">
      <div id="cutFill"><input id="seek" type="range" aria-label="Posición en el recorte" min="0" max="${cut.length}" value="0" step="1" disabled></div>
      <i class="cutPin" style="left:${percent(e.timeMs)}%"></i>
      ${handle('beforeMs','Segundos antes del evento') }${handle('afterMs','Segundos después del evento')}
    </div>
    <div class="range" aria-live="polite"><span id="trimStart"></span><b id="trimLength"></b><span id="trimEnd"></span></div>
    ${span.long?'<small class="warn">Secuencia larga. Se recorta desde su primer evento, hasta 60 s.</small>':''}`;
}

function paintTrim(span,values,cut){
  const start=cut?.start??span.t-values.beforeMs,end=cut?.end??span.end+values.afterMs;
  const rail=$('cutRange');
  rail.style.setProperty('--left',100*(start-span.start)/span.length+'%');
  rail.style.setProperty('--right',100*(span.start+span.length-end)/span.length+'%');
  $('trimStart').textContent='Inicio '+fmt(start);
  $('trimEnd').textContent='Fin '+fmt(end);
  $('trimLength').textContent=decimal(end-start);
  for(const key of ['beforeMs','afterMs']){
    const seconds=Math.ceil(values[key]/1000);
    const input=document.querySelector('[data-margin="'+key+'"]');
    input.value=seconds;
    for(const el of [input,rail.querySelector('[data-edge="'+key+'"]')]){
      el.setAttribute('aria-valuenow',seconds);
      el.setAttribute('aria-valuetext',seconds+' s');
    }
  }
}

function editPadding(key,by){
  const {values}=trimState(focused);
  applyMargin(key,Math.ceil(values[key]/1000)+by);
}

function applyMargin(key,seconds){
  const {span,values}=trimState(focused);
  const next=clipMargins(span,{...values,[key]:1000*Math.max(key==='beforeMs'?0:1,seconds)});
  if(next[key]===values[key])return paintTrim(span,values,cutReady);
  edits.set(focused.id,next);
  reloadAdjusted();
}

function wireTrim(e,cut){
  const {span,values}=trimState(e);
  paintTrim(span,values,cut);
  const rail=$('cutRange');
  for(const el of $('cutTools').querySelectorAll('[data-margin],[data-edge]')){
    const key=el.dataset.edge||el.dataset.margin;
    el.onkeydown=ev=>{
      const delta={ArrowDown:-1,ArrowUp:1,ArrowLeft:key==='beforeMs'?1:-1,ArrowRight:key==='beforeMs'?-1:1};
      if(ev.key in delta){ev.preventDefault();editPadding(key,delta[ev.key]);}
      if(ev.key==='Enter'&&el.dataset.margin){ev.preventDefault();el.blur();}
    };
    if(el.dataset.margin){
      el.setAttribute('aria-valuenow',el.value);
      el.onfocus=()=>el.select();
      el.onpointerup=()=>el.select();
      el.onbeforeinput=ev=>{if(ev.data&&/\D/.test(ev.data))ev.preventDefault();};
      el.oninput=()=>{if(!/^\d{0,2}$/.test(el.value))el.value=Math.ceil(values[key]/1000);};
      el.onchange=()=>{
        if(!el.isConnected)return;
        applyMargin(key,el.value===''?Math.ceil(values[key]/1000):Number(el.value));
      };
      continue;
    }
    el.onpointerdown=ev=>{
      if(ev.button!==0||!ev.isPrimary||preparing)return;
      ev.preventDefault();
      const rect=rail.getBoundingClientRect(),id=ev.pointerId;
      const sign=key==='beforeMs'?-1:1;
      let seconds=Math.ceil(values[key]/1000);
      el.setPointerCapture(id);
      el.onpointermove=move=>{
        if(move.pointerId!==id)return;
        const offset=sign*(move.clientX-ev.clientX)*span.length/rect.width;
        seconds=Math.max(key==='beforeMs'?0:1,Math.round((values[key]+offset)/1000));
        if(values[key]+offset>=span[key])seconds=Math.ceil(span[key]/1000);
        paintTrim(span,clipMargins(span,{...values,[key]:seconds*1000}));
      };
      const finish=end=>{
        if(end.pointerId!==id)return;
        el.onpointermove=el.onlostpointercapture=el.onpointercancel=el.onpointerup=null;
        if(el.hasPointerCapture(id))el.releasePointerCapture(id);
        if(end.type==='pointerup')applyMargin(key,seconds);
        else paintTrim(span,values,cut);
      };
      el.onpointerup=el.onpointercancel=el.onlostpointercapture=finish;
    };
  }
}
