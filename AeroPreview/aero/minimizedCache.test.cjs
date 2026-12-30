'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

function view(){
  const revoked=[],timers=new Map(),events=new EventTarget();
  const makeCard=(id,top)=>({dataset:{card:id},src:'card-'+id,isConnected:true,
    getBoundingClientRect:()=>({left:0,right:32,top,bottom:top+50})});
  const cards=[makeCard('a',-60),makeCard('b',-5),makeCard('c',190),makeCard('d',210)];
  const hero={src:'current',isConnected:true,classList:{add(){},contains(){return true;}},
    getClientRects:()=>[{}],getBoundingClientRect:()=>({bottom:200})};
  const elements={heroArt:hero,dialog:{open:false},main:{
    getBoundingClientRect:()=>({width:120,height:200,left:0,right:120,top:0,bottom:200})}};
  const document=Object.assign(events,{hidden:false,images:[hero,{src:'editor'}],
    querySelectorAll:selector=>selector.startsWith('.poster')?cards:[]});
  const ctx=vm.createContext({
    document,AbortController,record:{},latest:()=>({id:'s'}),
    $:id=>elements[id],matchMedia:()=>({matches:false}),
    games:cards.map(c=>({id:c.dataset.card,image:c.dataset.card})),
    URL:{createObjectURL:b=>'url-'+b,revokeObjectURL:url=>revoked.push(url)},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout:fn=>timers.delete(fn),
    api:{frame:async q=>q,card:async()=>null},
    Image:class {async decode(){}},
    dashCover:async q=>({blob:q.index,count:4}),
    IntersectionObserver:class {observe(){} disconnect(){} unobserve(){}}
  });
  const run=script=>vm.runInContext(script,ctx);
  for(const file of ['browser.js','previews.js'])run(readFileSync(join(__dirname,'../ui',file),'utf8'));
  const change=hidden=>{document.hidden=hidden;events.dispatchEvent(new Event('visibilitychange'));};
  const tick=async()=>{
    assert.equal(timers.size,1);
    const [fn]=timers.keys();
    timers.delete(fn);
    await fn();
  };
  return {ctx,run,revoked,change,timers,hero,tick,cards};
}

test('Recorta solo lo que no está en pantalla y respeta las tarjetas parcialmente visibles',()=>{
  const {run,ctx,change,revoked,cards}=view();
  run(`
    for(const src of ['current','old','editor'])stills.set(src,{src});
    for(const g of games)cardsByCover.set(g.image,{url:'card-'+g.id,done:true});
    clipImages.set('out',{isConnected:false,removeAttribute(key){this.removed=key;}});
    clipImages.set('in',{isConnected:true});
  `);
  ctx.trimPreviews();
  assert.deepEqual(revoked,[]);
  change(true);
  ctx.trimPreviews();
  ctx.trimPreviews();
  assert.deepEqual(revoked.sort(),['card-a','card-d','old']);
  assert.equal(run("clipImages.size===1&&clipImages.has('in')"),true);
  assert.equal(run("stills.has('current')&&stills.has('editor')"),true);
  assert.equal(cards[1].src,'card-b');
  assert.equal(cards[2].src,'card-c');
  assert.equal(cards[0].src,'assets/city.svg');
  change(false);
  ctx.trimPreviews();
  assert.equal(revoked.length,3);
});

test('Ocultar suspende la rotación sin cambiar la imagen ni duplicar temporizadores',async()=>{
  const {ctx,timers,hero,change,tick}=view();
  ctx.startPreviews();
  await tick();
  assert.equal(hero.src,'url-0');
  change(true);
  assert.equal(timers.size,0);
  ctx.trimPreviews();
  change(false);
  change(false);
  assert.equal(timers.size,1);
  assert.equal([...timers.values()][0],9000);
  assert.equal(hero.src,'url-0');
  await tick();
  assert.equal(hero.src,'url-1');
  ctx.stopPreviews();
  change(true);
  change(false);
  assert.equal(timers.size,0);
});

test('Un fotograma pendiente se cancela al ocultar y el resultado tardío no se almacena',async()=>{
  const {ctx,change,hero,run,tick}=view();
  const next=Promise.withResolvers();
  ctx.api.frame=()=>next.promise;
  ctx.startPreviews();
  const work=tick();
  change(true);
  next.resolve({index:0});
  await work;
  assert.equal(run('stills.size'),0);
  assert.equal(hero.src,'current');
});

test('La respuesta tardía de una tarjeta desalojada no vuelve a crear su URL',async()=>{
  const {ctx,change,run}=view();
  const next=Promise.withResolvers();
  ctx.api.card=()=>next.promise;
  const work=ctx.requestCard(ctx.games[0]);
  change(true);
  ctx.trimPreviews();
  next.resolve(new Uint8Array([1]));
  await work;
  assert.equal(run('cardsByCover.size'),0);
});

test('El preload libera memoria de Chromium solo si la ventana sigue oculta y hubo desalojos',()=>{
  let listener,api,trims=0,clears=0;
  const electron={
    contextBridge:{exposeInMainWorld(name,bridge){if(name==='steamHighlights')api=bridge;}},
    ipcRenderer:{
      on(name,fn){assert.equal(name,'windows:trim');listener=fn;},
      removeListener(name,fn){assert.equal(fn,listener);listener=null;}
    },
    webFrame:{clearCache(){clears++;}}
  };
  const document={hidden:false};
  const ctx=vm.createContext({require:()=>electron,document,process:{platform:'linux',argv:[]}});
  vm.runInContext(readFileSync(join(__dirname,'preload.cjs'),'utf8'),ctx);
  const stop=api.onTrim(()=>++trims===1);
  listener();
  assert.equal(trims,0);
  document.hidden=true;
  listener();
  listener();
  assert.equal(trims,2);
  assert.equal(clears,1);
  stop();
  assert.equal(listener,null);
});

test('La portada de Steam no inicia un ciclo de vídeo al volver de una minimización',()=>{
  const {ctx,timers,change}=view();
  ctx.api.coverMode='steam';
  ctx.startPreviews();
  change(true);
  ctx.trimPreviews();
  change(false);
  assert.equal(timers.size,0);
});

test('Reanuda miniaturas sin lanzar solicitudes mientras la biblioteca está oculta',async()=>{
  const {ctx,change,run}=view();
  let publish,requests=0;
  const target={isConnected:true,dataset:{id:'first'},querySelector:()=>({isConnected:true})};
  ctx.IntersectionObserver=class {
    constructor(cb){publish=cb;}
    observe(){}
    unobserve(){}
    disconnect(){}
  };
  ctx.api.thumbnail=async()=>{requests++;return null;};
  ctx.startPreviews();
  change(true);
  publish([{isIntersecting:true,target}]);
  assert.equal(requests,0);
  change(false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests,1);
  assert.equal(run('clipImages.size'),0);
});
