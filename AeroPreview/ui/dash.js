'use strict';
function releaseVideo(video){
  if(!video)return;
  video.ontimeupdate=video.onseeked=video.onerror=null;
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.remove?.();
}

// Use one MSE representation per track and shift both clocks together.
// The first fragment can start before the selected clip.
function dashSession(video,plan,onFailure){
  const controller=new AbortController(),{signal}=controller;
  const channels=[];
  const base=Math.min(...plan.tracks.map(t=>t.originMs));
  const start=(plan.startMs-base)/1000,end=(plan.endMs-base)/1000;
  const still=plan.tracks.length===1;
  let url,source,busy=false,again=false,ready=false,bytes=0,reads=0,watch;
  const on=(el,type,fn)=>el.addEventListener(type,fn,{signal});
  function dispose(){
    if(signal.aborted)return;
    clearTimeout(watch);
    controller.abort();
    ready=false;
    // Remove tracks before detaching the element, even if an append is pending.
    for(const {sb} of channels){
      if(source.readyState==='open'&&sb.updating){
        try{sb.abort();}catch{/* La pista ya se está cerrando. */}
      }
      if(source.readyState==='open'||source.readyState==='ended'){
        try{source.removeSourceBuffer(sb);}catch{/* El origen ya descartó la pista. */}
      }
    }
    releaseVideo(video);
    channels.length=0;
    source=null;
    if(url)URL.revokeObjectURL(url);
    void api.release(plan.token).catch(()=>{});
  }
  function fail(error){
    if(signal.aborted)return;
    dispose();
    onFailure(error);
  }
  function wait(el,name,action){
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(Error('Tiempo de espera agotado al leer DASH.')),10000);
      const cancel=()=>finish(new DOMException('Cancelado','AbortError'));
      const ok=()=>finish();
      const bad=()=>finish(Error('No se pudo decodificar el fragmento DASH.'));
      function finish(error){
        clearTimeout(timer);
        el.removeEventListener(name,ok);
        el.removeEventListener('error',bad);
        signal.removeEventListener('abort',cancel);
        if(error)reject(error);else resolve();
      }
      el.addEventListener(name,ok);
      el.addEventListener('error',bad);
      signal.addEventListener('abort',cancel);
      try{signal.throwIfAborted();action();}catch(error){finish(error);}
    });
  }
  async function append(ch,index){
    signal.throwIfAborted();
    const data=await api.segment({token:plan.token,kind:ch.kind,index});
    signal.throwIfAborted();
    if(!data?.byteLength)throw Error('El fragmento ya no está disponible.');
    reads++;bytes+=data.byteLength;
    await wait(ch.sb,'updateend',()=>ch.sb.appendBuffer(data));
  }
  function part(ch,t){
    return Math.max(1,Math.min(ch.count,1+Math.floor((t*1000+base-ch.originMs)/ch.step)));
  }
  async function fill(ch,t,initial){
    const {sb}=ch;
    const wanted=part(ch,t);
    // Keep one preroll segment for internal seeks across GOP and AAC boundaries.
    if(wanted<ch.low||wanted>ch.high+1){
      if(sb.buffered.length)await wait(sb,'updateend',()=>sb.remove(0,Infinity));
      ch.low=Math.max(1,wanted-1);ch.high=ch.low-1;
    }
    if(!initial&&wanted-ch.low>Math.ceil(6000/ch.step)+1){
      const keep=wanted-Math.ceil(6000/ch.step);
      const limit=(ch.originMs-base+(keep-1)*ch.step)/1000;
      if(limit>0)await wait(sb,'updateend',()=>sb.remove(0,limit));
      ch.low=keep;
    }
    const until=part(ch,Math.min(end,t+(still?0:initial?0.15:6)));
    while(ch.high<until){
      await append(ch,ch.high+1);
      ch.high++;
      if(again&&!initial)break;
    }
  }
  async function pump(){
    if(!ready||signal.aborted)return;
    if(busy){again=true;return;}
    busy=true;
    try{
      do{
        again=false;
        const t=Math.max(start,video.currentTime);
        await Promise.all(channels.map(ch=>fill(ch,t,false)));
        if(signal.aborted)return;
        if(source.readyState==='open'&&channels.every(c=>c.high===c.count)){
          source.endOfStream();
        }
      }while(again&&!signal.aborted);
    }catch(error){fail(error);}
    finally{busy=false;}
  }
  function seek(ms){
    video.currentTime=Math.max(start,Math.min(end-0.001,start+ms/1000));
  }
  function status(){
    const quality=video.getVideoPlaybackQuality();
    return {motor:'DASH local / MSE',pistas:plan.tracks.map(t=>t.mime).join(' + '),
      inicioMedioMs:plan.startMs,finMedioMs:plan.endMs,lecturas:reads,
      MiB:+(bytes/1048576).toFixed(2),frames:quality.totalVideoFrames,descartados:quality.droppedVideoFrames,
      bufferDesdeSeg:video.buffered.length?video.buffered.start(0):null,
      bufferHastaSeg:video.buffered.length?video.buffered.end(video.buffered.length-1):null};
  }
  async function init(ms=0){
    signal.throwIfAborted();
    if(!window.MediaSource)throw Error('Esta versión de Electron no ofrece Media Source Extensions.');
    for(const track of plan.tracks){
      if(!MediaSource.isTypeSupported(track.mime)){
        throw Error('Electron no admite '+track.mime+' en este equipo. Puedes exportar el clip a MP4.');
      }
    }
    source=new MediaSource();
    url=URL.createObjectURL(source);
    await wait(source,'sourceopen',()=>{video.src=url;});
    signal.throwIfAborted();
    source.duration=end;
    for(const track of plan.tracks){
      const sb=source.addSourceBuffer(track.mime);
      sb.timestampOffset=-base/1000;
      // A cover frame may fall between two video samples.
      if(!still)sb.appendWindowEnd=end;
      channels.push({...track,sb,count:track.last-track.first+1,low:1,high:0});
    }
    const target=Math.max(start,Math.min(end-0.001,start+ms/1000));
    await Promise.all(channels.map(async ch=>{
      await append(ch,0);
      await fill(ch,target,true);
    }));
    signal.throwIfAborted();
    // Steam may start a track a few milliseconds after its nominal boundary.
    const first=Math.max(...channels.map(c=>c.sb.buffered.length?c.sb.buffered.start(0):0));
    if(!channels.every(c=>c.sb.buffered.length)||first>=end)throw Error('El intervalo es demasiado corto o no tiene muestras decodificables.');
    if(still&&source.readyState==='open')source.endOfStream();
    // Seeking can finish before the video frame is ready for the canvas.
    let frame;
    await wait(video,'seeked',()=>{
      video.currentTime=Math.max(first,target);
      if(still&&video.requestVideoFrameCallback){
        frame=new Promise(resolve=>{
          const callback=video.requestVideoFrameCallback(finish);
          const timeout=setTimeout(finish,180);
          signal.addEventListener('abort',finish,{once:true});
          function finish(){
            signal.removeEventListener('abort',finish);
            clearTimeout(timeout);
            video.cancelVideoFrameCallback(callback);
            resolve();
          }
        });
      }
    });
    if(frame)await frame;
    signal.throwIfAborted();
    if(still)return;
    ready=true;
    on(video,'error',()=>fail(Error('Error del decodificador DASH. Comprueba el códec y los fragmentos.')));
    on(video,'seeking',()=>{
      if(video.currentTime+0.001<start){seek(0);return;}
      void pump();
    });
    on(video,'play',()=>{if(video.currentTime<start||video.currentTime>=end-0.001)seek(0);void pump();});
    on(video,'timeupdate',()=>{if(!video.paused)void pump();});
    on(video,'waiting',()=>{
      clearTimeout(watch);
      watch=setTimeout(()=>{if(!video.paused&&video.readyState<3)fail(Error('La lectura DASH se detuvo. Revisa los fragmentos.'));},12000);
      void pump();
    });
    on(video,'playing',()=>clearTimeout(watch));
    void pump();
  }
  return {init,dispose,seek,status,elapsed:()=>Math.max(0,Math.round((video.currentTime-start)*1000))};
}

async function dashCover(result,signal){
  if(!result)return null;
  const video=document.createElement('video');
  video.muted=true;
  const player=dashSession(video,result.plan,()=>{});
  const stop=()=>player.dispose();
  signal?.addEventListener('abort',stop,{once:true});
  try{
    signal?.throwIfAborted();
    await player.init();
    const canvas=document.createElement('canvas');
    canvas.width=Math.min(1920,video.videoWidth);
    canvas.height=Math.round(canvas.width*video.videoHeight/video.videoWidth);
    if(!canvas.width||!canvas.height)return null;
    try{
      canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
      const {plan,...rest}=result;
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',0.92));
      return blob?{...rest,blob}:null;
    }finally{
      // Keep only the JPEG. The temporary canvas may occupy several MiB.
      canvas.width=canvas.height=0;
    }
  }finally{signal?.removeEventListener('abort',stop);player.dispose();}
}
