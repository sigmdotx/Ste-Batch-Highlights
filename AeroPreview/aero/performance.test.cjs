'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');

function library(saved,reduced=false){
  const attrs=new Set(),listeners={},timers=new Map(),calls=[];
  const hero={src:'steam.jpg',isConnected:true,classList:Object.assign(new Set(),{contains(key){return this.has(key);}}),
    getClientRects:()=>[{}],getBoundingClientRect:()=>({bottom:200})};
  const addEventListener=(key,fn)=>{listeners[key]=fn;};
  const document={
    hidden:false,focused:true,hasFocus(){return this.focused;},
    documentElement:{toggleAttribute(key,on){if(on)attrs.add(key);else attrs.delete(key);}},
    addEventListener,querySelectorAll:()=>[]
  };
  const ctx=vm.createContext({
    document,window:{addEventListener},
    localStorage:{getItem:()=>saved,setItem:(_,value)=>{saved=value;}},
    AbortController,stills:new Map(),record:{},latest:()=>({id:'game'}),
    $:id=>id==='heroArt'?hero:{open:false},matchMedia:()=>({matches:reduced}),
    api:{frame:async query=>{calls.push(query.index);return query;}},
    URL:{createObjectURL:blob=>blob,revokeObjectURL(){}},
    dashCover:async frame=>({blob:'frame-'+frame.index,count:4}),
    Image:class {async decode(){}},IntersectionObserver:class {disconnect(){}},
    setTimeout(fn,ms){timers.set(fn,ms);return fn;},clearTimeout:fn=>timers.delete(fn)
  });
  for(const file of ['performance.js','previews.js']){
    vm.runInContext(readFileSync(join(__dirname,'../ui',file),'utf8'),ctx,{filename:file});
  }
  async function tick(){
    assert.equal(timers.size,1);
    const [fn]=timers.keys();
    timers.delete(fn);
    await fn();
  }
  return {prefs:vm.runInContext('visualPreferences',ctx),attrs,document,listeners,
    start:ctx.startPreviews,stop:ctx.stopPreviews,timers,tick,calls,hero,stored:()=>saved};
}

test('El modo normal rota la portada y tolera preferencias dañadas',async()=>{
  for(const saved of [undefined,'{','{"performance":"true","cover":"other"}']){
    const ui=library(saved);
    assert.equal(ui.prefs.enabled,false);
    assert.equal(ui.prefs.cover(),'dynamic');
    ui.start();
    await ui.tick();
    await ui.tick();
    assert.deepEqual(ui.calls,[0,1]);
    ui.stop();
    assert.equal(ui.timers.size,0);
  }
});

test('El modo de rendimiento conserva la portada manual al reiniciar y evita decodificar video',async()=>{
  const ui=library();
  assert.ok(ui.prefs.save(true,'fixed'));
  const other=library(ui.stored());
  assert.equal(other.prefs.cover(),'steam');
  assert.ok(other.attrs.has('data-performance'));
  other.start();
  assert.equal(other.hero.src,'steam.jpg');
  assert.ok(other.hero.classList.has('realFrame'));
  assert.equal(other.timers.size,0);
  assert.deepEqual(other.calls,[]);
  other.stop();
  assert.ok(other.prefs.save(false,other.prefs.preferred));
  assert.equal(other.prefs.cover(),'fixed');
  other.start();
  await other.tick();
  assert.deepEqual(other.calls,[0]);
  assert.equal(other.timers.size,0);
});

test('Se puede elegir Steam sin desactivar efectos y se respeta el movimiento reducido',async()=>{
  const ui=library();
  ui.prefs.save(false,'steam');
  ui.start();
  assert.equal(ui.attrs.size,0);
  assert.equal(ui.timers.size,0);
  const reduced=library(undefined,true);
  reduced.start();
  await reduced.tick();
  assert.equal(reduced.timers.size,0);
});

test('La pausa requiere el modo de rendimiento y se reanuda solo con foco y visibilidad',()=>{
  const {prefs,document,listeners,attrs}=library();
  document.focused=false;
  listeners.blur();
  assert.equal(attrs.size,0);
  prefs.save(true,'dynamic');
  assert.ok(attrs.has('data-background'));
  document.hidden=true;
  document.focused=true;
  listeners.focus();
  assert.ok(attrs.has('data-background'));
  document.hidden=false;
  listeners.visibilitychange();
  assert.ok(!attrs.has('data-background'));
  document.focused=false;
  listeners.blur();
  assert.ok(attrs.has('data-background'));
  prefs.save(false,'dynamic');
  assert.equal(attrs.size,0);
});
