'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const script = readFileSync(join(__dirname,'../ui/dash.js'),'utf8');

function setup(){
  const released=[], revoked=[];
  const plan={token:'session',startMs:0,endMs:1000,
    tracks:[{mime:'video/mp4',kind:'video',step:1000,originMs:0,first:1,last:1}]};
  const canvas={getContext:()=>({drawImage(){}}),toBlob:(done,type,quality)=>done({type,quality})};
  const video=Object.assign(new EventTarget(),{
    videoWidth:1280,videoHeight:720,
    pause(){this.paused=true},
    removeAttribute(key){delete this[key]},
    load(){this.loaded=true}
  });
  Object.defineProperty(video,'currentTime',{set(){video.dispatchEvent(new Event('seeked'))}});
  class MediaSource extends EventTarget {
    static isTypeSupported(){return true}
    addSourceBuffer(){
      return Object.assign(new EventTarget(),{
        buffered:{length:1,start:()=>0},
        appendBuffer(){this.dispatchEvent(new Event('updateend'))}
      });
    }
  }
  const ctx=vm.createContext({
    window:{MediaSource},MediaSource,AbortController,DOMException,setTimeout,clearTimeout,
    document:{createElement:name=>name==='video'?video:canvas},
    api:{segment:async()=>new ArrayBuffer(1),release:async token=>released.push(token)},
    URL:{
      createObjectURL(source){
        queueMicrotask(()=>source.dispatchEvent(new Event('sourceopen')));
        return 'blob:test';
      },
      revokeObjectURL:url=>revoked.push(url)
    }
  });
  vm.runInContext(script,ctx);
  return {ctx,plan,video,canvas,released,revoked};
}

test('Cerrar durante una lectura cancela la reproducción y libera el token una vez',async()=>{
  const {ctx,plan,video,released,revoked}=setup();
  const started=Promise.withResolvers(), read=Promise.withResolvers();
  ctx.api.segment=()=>{started.resolve();return read.promise};
  const player=ctx.dashSession(video,plan,assert.fail);
  video.ontimeupdate=video.onseeked=assert.fail;
  const pending=player.init();
  await started.promise;
  player.dispose();
  player.dispose();
  read.resolve(new ArrayBuffer(1));
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(video.src,undefined);
  assert.ok(video.paused&&video.loaded);
  assert.equal(video.ontimeupdate,null);
  assert.equal(video.onseeked,null);
  assert.deepEqual(released,['session']);
  assert.deepEqual(revoked,['blob:test']);
});

test('Al generar el JPEG se descarta el lienzo temporal, incluso si falla la codificación',async()=>{
  for(const fail of [false,true]){
    const {ctx,plan,canvas,released,revoked}=setup();
    if(fail)canvas.toBlob=()=>{throw Error('Error JPEG')};
    const frame=ctx.dashCover({plan,id:1});
    if(fail)await assert.rejects(frame,/Error JPEG/);
    else assert.deepEqual((await frame).blob,{type:'image/jpeg',quality:0.92});
    assert.equal(canvas.width,0);
    assert.equal(canvas.height,0);
    assert.deepEqual(released,['session']);
    assert.deepEqual(revoked,['blob:test']);
  }
});

test('Desvincula audio y video aunque haya un append pendiente y una pista ya se haya cerrado',async()=>{
  const {ctx,plan,video,released,revoked}=setup();
  const started=Promise.withResolvers(),log=[];
  plan.tracks.push({...plan.tracks[0],mime:'audio/mp4',kind:'audio'});
  const proto=ctx.MediaSource.prototype;
  proto.readyState='open';
  proto.addSourceBuffer=mime=>Object.assign(new EventTarget(),{
    mime,updating:false,
    appendBuffer(){this.updating=true;started.resolve();},
    abort(){log.push('abort '+mime);this.updating=false;}
  });
  proto.removeSourceBuffer=sb=>{
    log.push('remove '+sb.mime);
    if(sb.mime==='video/mp4')throw new DOMException('Ya cerrada','NotFoundError');
  };
  video.remove=()=>log.push('detach');
  const player=ctx.dashSession(video,plan,assert.fail);
  const pending=player.init();
  await started.promise;
  player.dispose();
  player.dispose();
  await assert.rejects(pending,{name:'AbortError'});
  assert.deepEqual(log,['abort video/mp4','remove video/mp4','abort audio/mp4','remove audio/mp4','detach']);
  assert.deepEqual(released,['session']);
  assert.deepEqual(revoked,['blob:test']);
});

test('Al cerrar antes de iniciar no vuelve a crear el origen multimedia',async()=>{
  const {ctx,plan,video,released,revoked}=setup();
  const player=ctx.dashSession(video,plan,assert.fail);
  player.dispose();
  await assert.rejects(player.init(),{name:'AbortError'});
  assert.deepEqual(released,['session']);
  assert.deepEqual(revoked,[]);
});

test('Cerrar el MP4 quita el manejador, la fuente y el elemento',()=>{
  const {ctx,video}=setup();
  video.src='file:///clip.mp4';
  video.onerror=assert.fail;
  video.remove=()=>{video.removed=true;};
  ctx.releaseVideo(video);
  assert.ok(video.paused&&video.loaded&&video.removed);
  assert.equal(video.src,undefined);
  assert.equal(video.onerror,null);
  ctx.releaseVideo(null);
});

test('La miniatura espera al compositor y cancela la espera si se cierra el editor',async()=>{
  for(const abort of [false,true]){
    const {ctx,video,plan,released,canvas}=setup();
    const requested=Promise.withResolvers();
    const cancellations=[];
    video.requestVideoFrameCallback=fn=>{requested.resolve(fn);return 42;};
    video.cancelVideoFrameCallback=id=>cancellations.push(id);
    const controller=new AbortController();
    const result=ctx.dashCover({plan},controller.signal);
    const present=await requested.promise;
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(canvas.width,undefined);
    if(abort){
      controller.abort();
      await assert.rejects(result,{name:'AbortError'});
    }else{
      present();
      assert.equal((await result).blob.quality,0.92);
    }
    assert.deepEqual(cancellations,[42]);
    assert.deepEqual(released,['session']);
  }
});
