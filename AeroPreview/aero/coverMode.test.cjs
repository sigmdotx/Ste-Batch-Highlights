'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

function library(mode, reduced = false) {
  const calls = [], timers = new Map(), observed = [];
  const hero = {
    src:'steam.jpg', isConnected:true, classList:new Set(),
    getClientRects:()=>[{}], getBoundingClientRect:()=>({bottom:200})
  };
  const poster = {isConnected:true};
  const elements = {heroArt:hero, dialog:{open:false}, stage:{querySelector:()=>poster}};
  const electron = {
    contextBridge:{exposeInMainWorld(name,value){if(name==='steamHighlights')ctx.api=value}},
    ipcRenderer:{async invoke(channel,query){calls.push({channel,query});return query}}
  };
  const ctx = vm.createContext({
    require:()=>electron, process:{argv:mode ? ['--sh-cover='+mode] : []},
    AbortController, stills:new Map(), record:{}, current:{id:'session'}, ticket:1,
    latest:()=>ctx.current, $:id=>elements[id], matchMedia:()=>({matches:reduced}),
    document:{addEventListener(){}, querySelectorAll:()=>['clip']},
    IntersectionObserver:class {observe(el){observed.push(el)} disconnect(){}},
    Image:class {async decode(){}},
    dashCover:async frame=>({blob:'frame-'+(frame.index??frame.id),count:4}),
    URL:{createObjectURL:blob=>blob,revokeObjectURL(){}},
    setTimeout(fn,ms){timers.set(fn,ms);return fn}, clearTimeout:fn=>timers.delete(fn)
  });
  for(const file of ['preload.cjs','../ui/previews.js']){
    vm.runInContext(readFileSync(join(__dirname,file),'utf8'),ctx,{filename:file});
  }
  async function tick(){
    assert.equal(timers.size,1);
    const [fn]=timers.keys();
    timers.delete(fn);
    await fn();
  }
  ctx.startPreviews();
  return {ctx,hero,poster,calls,observed,timers,tick};
}

test('Steam conserva el arte y el estilo sin iniciar trabajo de video para la portada',async()=>{
  const {ctx,hero,poster,calls,observed,timers,tick}=library('steam');
  assert.equal(hero.src,'steam.jpg');
  assert.ok(hero.classList.has('realFrame'));
  assert.equal(timers.size,0);
  assert.equal(ctx.stills.size,0);
  assert.deepEqual(calls,[]);
  assert.deepEqual(observed,['clip']);
  ctx.preloadPoster({id:'event'},1);
  await tick();
  assert.equal(poster.src,'frame-event');
  assert.equal(calls.length,1);
  assert.equal(calls[0].channel,'library:frame');
  assert.equal(calls[0].query.id,'event');
});

test('La portada predeterminada rota y al salir se cancela el avance',async()=>{
  const {ctx,hero,timers,tick}=library();
  await tick();
  assert.equal(hero.src,'frame-0');
  await tick();
  assert.equal(hero.src,'frame-1');
  assert.equal(timers.size,1);
  ctx.stopPreviews();
  assert.equal(timers.size,0);
});

test('El modo fijo y la preferencia de movimiento reducido conservan un único fotograma',async()=>{
  for(const {hero,calls,timers,tick} of [library('fixed'),library(undefined,true)]){
    await tick();
    assert.equal(hero.src,'frame-0');
    assert.equal(calls.length,1);
    assert.equal(timers.size,0);
  }
});

test('El editor libera los JPEG expulsados y descarta resultados cancelados',async()=>{
  const revoked=[];
  const ctx=vm.createContext({
    URL:{createObjectURL:blob=>'blob:'+blob,revokeObjectURL:url=>revoked.push(url)},
    api:{frame:async query=>query},dashCover:async frame=>({blob:frame.id}),
    visibleCatalog:data=>data
  });
  for(const file of ['browser.js','previews.js']){
    vm.runInContext(readFileSync(join(__dirname,'../ui',file),'utf8'),ctx,{filename:file});
  }
  const controller=new AbortController();
  for(let id=1;id<=11;id++)await ctx.still({id},String(id),controller.signal);
  assert.deepEqual(revoked,['blob:1']);
  const pending=ctx.still({id:12},'12',controller.signal);
  controller.abort();
  assert.equal(await pending,null);
  ctx.splitCatalog({games:[],profiles:[]});
  assert.deepEqual(revoked,Array.from({length:11},(_,i)=>'blob:'+(i+1)));
  assert.equal(vm.runInContext('stills.size',ctx),0);
});

test('Solo se solicitan tarjetas visibles y se liberan las que salen del catálogo',async()=>{
  let notify;
  const called=[],revoked=[];
  const games=[{id:'730',image:'cover-a'},{id:'20',image:'cover-b'}];
  const items=games.map(g=>({isConnected:true,dataset:{card:g.id},style:{}}));
  const ctx=vm.createContext({
    api:{card:async id=>{called.push(id);return Buffer.from('png')}},
    Blob, URL:{createObjectURL:()=> 'blob:tile',revokeObjectURL:url=>revoked.push(url)},
    document:{querySelectorAll:()=>items},
    IntersectionObserver:class {
      constructor(fn){notify=fn}
      observe(){} unobserve(){} disconnect(){}
    }
  });
  vm.runInContext(readFileSync(join(__dirname,'../ui/previews.js'),'utf8'),ctx);
  ctx.observeCards(games);
  notify(items.map((target,i)=>({target,isIntersecting:i===0})));
  await ctx.requestCard(games[0]);
  assert.deepEqual(called,['730']);
  assert.match(items[0].src,/blob:tile/);
  ctx.pruneCards(games);
  assert.equal(ctx.cardImage(games[0]),'blob:tile');
  ctx.pruneCards([]);
  assert.deepEqual(revoked,['blob:tile']);
});

test('La vista previa reutiliza la portada solo si coincide la sesión y el evento',async()=>{
  const {ctx,poster,calls,tick}=library('steam');
  const event={id:'shot',timeMs:3300,kind:'kill'};
  ctx.stills.set('otra:hero:0',{...event,src:'otra'});
  ctx.stills.set('session:hero:0',{...event,timeMs:3000,src:'anterior'});
  ctx.stills.set('session:hero:1',{...event,src:'correcta'});
  ctx.preloadPoster(event,1);
  await tick();
  assert.equal(poster.src,'correcta');
  assert.equal(calls.length,0);
  ctx.preloadPoster({...event,timeMs:4200},1);
  await tick();
  assert.equal(calls.length,1);
  assert.equal(poster.src,'frame-shot');
});

test('Salir del editor libera sus imágenes una vez y conserva la portada de la biblioteca',()=>{
  const {ctx,calls}=library('steam');
  const revoked=[];
  ctx.URL.revokeObjectURL=url=>revoked.push(url);
  ctx.focused={id:'one'};
  ctx.stills.set('session:hero:0',{src:'hero'});
  ctx.stills.set('session:event:one',{src:'poster'});
  ctx.stills.set('session:event:two',{src:'second'});
  const script=file=>readFileSync(join(__dirname,'../ui',file),'utf8');
  const review=vm.createContext({
    current:ctx.current,focused:ctx.focused,api:ctx.api,
    ticket:1,clearTimeout,cancelPoster:ctx.cancelPoster,URL:ctx.URL
  });
  vm.runInContext(script('browser.js'),review);
  vm.runInContext(script('review.js'),review);
  review.entries=ctx.stills;
  vm.runInContext('for(const [key,item] of entries)stills.set(key,item)',review);
  review.disposePlayer();
  assert.equal(calls.length,0);
  review.leaveReview();
  review.leaveReview();
  assert.deepEqual(revoked,['poster','second']);
  assert.equal(vm.runInContext("stills.get('session:hero:0').src",review),'hero');
  assert.equal(review.current,null);
  assert.equal(review.focused,null);
  assert.deepEqual(calls,[{channel:'library:closeReview',query:'session'}]);
});
