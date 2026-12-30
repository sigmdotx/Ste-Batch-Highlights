'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {runInNewContext} = require('node:vm');

const model = runInNewContext(readFileSync(join(__dirname,'../ui/trim.js'),'utf8') +
  '\n;({trimWindow,clipMargins})');
const {trimWindow,clipMargins} = model;

test('La ventana de un minuto se desplaza al llegar a los extremos', ()=>{
  for(const [timeMs,start] of [[1000,0],[50000,20000],[98000,40000]]){
    const window=trimWindow({timeMs,bounds:[0,100000]});
    assert.equal(window.start,start);
    assert.equal(window.length,60000);
    assert.equal(window.beforeMs+window.afterMs,60000);
  }
});

test('Una selección manual en un tramo de 49 s no incluye el hueco anterior', ()=>{
  const window=trimWindow({timeMs:52250},[[0,20000],[50000,99000]]);
  assert.equal(window.start,50000);
  assert.equal(window.length,49000);
  const margins=clipMargins(window,{beforeMs:3000,afterMs:47000});
  assert.deepEqual({...margins},{beforeMs:2250,afterMs:46750});
});

test('La duración de la secuencia forma parte del minuto disponible', ()=>{
  const window=trimWindow({timeMs:50000,spanMs:33000,bounds:[9000,120000]});
  assert.equal(window.beforeMs+33000+window.afterMs,60000);
  const long=trimWindow({timeMs:30000,spanMs:70000,bounds:[0,120000]});
  assert.equal(long.long,true);
  assert.equal(long.start,30000);
  assert.equal(long.afterMs,60000);
});
