'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp, mkdir, rm, writeFile} = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join, dirname} = require('node:path');
const {pathToFileURL} = require('node:url');
const {clipAction} = require('./clipActions.cjs');

async function gallery(t) {
  const root = await mkdtemp(join(tmpdir(), 'clips-'));
  t.after(() => rm(root, {recursive:true, force:true}));
  const files = {
    a:join(root,'101','730','a.mp4'), b:join(root,'101','730','b.mp4'),
    c:join(root,'101','1422450','c.mp4')
  };
  for (const file of Object.values(files)) {
    await mkdir(dirname(file), {recursive:true});
    await writeFile(file, 'test');
  }
  const shown = [], trashed = [], opened = [];
  const shell = {
    showItemInFolder:path=>shown.push(path),
    trashItem:async path=>trashed.push(path),
    openExternal:async url=>opened.push(url)
  };
  const run = (request, confirm=()=>false) => clipAction({
    root, movie:id=>pathToFileURL(files[id]).href, shell, confirm
  }, request);
  return {run,files,shown,trashed,opened};
}

test('Abre una sola ventana por carpeta y no adjunta rutas locales al sitio', async t=>{
  const {run,files,shown,opened} = await gallery(t);
  await run({action:'social', network:'youtube', ids:['a','b','a','c']});
  assert.deepEqual(shown,[files.a,files.c]);
  assert.deepEqual(opened,['https://studio.youtube.com/']);
  await assert.rejects(run({action:'social',network:'file:///test',ids:['a']}));
  await assert.rejects(run({action:'reveal',ids:['a','missing']}));
  assert.equal(shown.length,2);
  assert.equal(opened.length,1);
});

test('Cancelar conserva todos los clips, incluso con una selección múltiple', async t=>{
  const {run,trashed} = await gallery(t);
  const result = await run({action:'trash',ids:['a','b']});
  assert.equal(result.cancelled,true);
  assert.deepEqual(trashed,[]);
});

test('Comprueba cambios después de confirmar y notifica errores parciales sin borrar definitivamente', async t=>{
  const {run,files,trashed} = await gallery(t);
  const result = await run({action:'trash',ids:['a','a','b']}, async names=>{
    assert.deepEqual(names,['a.mp4','b.mp4']);
    await writeFile(files.a,'nuevo contenido');
    return true;
  });
  assert.deepEqual(result,{removed:1,failed:['a']});
  assert.deepEqual(trashed,[files.b]);
});
