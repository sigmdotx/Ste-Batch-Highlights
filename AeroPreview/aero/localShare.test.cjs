'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { mkdtemp, mkdir, writeFile, rm, symlink } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { setTimeout: delay } = require('node:timers/promises');
const { adapters, snapshot, listen } = require('./localShare.cjs');

const local = { address: '127.0.0.1', cidr: '127.0.0.1/8' };
const content = Buffer.from('0123456789');

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'Steam LAN '));
  t.after(() => rm(root, { force: true, recursive: true }));
  const dir = join(root, '10', '730');
  await mkdir(dir, { recursive: true });
  const path = join(dir, 'acción & gol.mp4');
  await writeFile(path, content);
  await writeFile(join(dir, 'otro.mp4'), 'private');
  const movie = id => {
    if (id !== 'clip') throw Error('ID desconocido');
    return pathToFileURL(path).href;
  };
  const files = await snapshot(root, movie, ['clip','clip']);
  assert.equal(files.length, 1);
  return { root, path, movie, files };
}

async function session(t) {
  const { files, path } = await fixture(t);
  const s = await listen({ adapter: local, files });
  t.after(s.stop);
  const { url } = s.info;
  const access = async () => {
    const r = await fetch(url + 'request', {
      method: 'POST', headers: { origin: new URL(url).origin }, redirect: 'manual'
    });
    assert.equal(r.status, 303);
    return r.headers.get('set-cookie').split(';')[0];
  };
  return { ...s, url, access, path };
}

test('Solo ofrece adaptadores IPv4 privados activos', () => {
  const row = address => ({ family: 'IPv4', address, cidr: address + '/24' });
  const list = adapters({
    WiFi: ['192.168.1.1','172.31.0.1','172.32.0.1','8.8.8.8','169.254.2.3','10.0.0.4'].map(row),
    Loopback: [{ ...row('10.0.0.3'), internal: true }]
  });
  assert.deepEqual(list.map(x => x.address), ['192.168.1.1','172.31.0.1','10.0.0.4']);
});

test('Rechaza rutas, uniones de directorio y selecciones inválidas', async t => {
  const { root, movie, path } = await fixture(t);
  for (const ids of [[], [path], ['otro'], Array(101).fill('clip')])
    await assert.rejects(snapshot(root, movie, ids));
  await symlink(join(root, '10'), join(root, '20'), 'junction');
  const alias = pathToFileURL(join(root, '20', '730', 'acción & gol.mp4')).href;
  await assert.rejects(snapshot(root, () => alias, ['clip']));
});

test('Solo un navegador con código aprobado puede ver los clips elegidos', async t => {
  const s = await session(t);
  assert.match(s.info.image, /^data:image\/gif;base64,/);
  assert.equal(s.info.bytes, content.length);
  assert.equal((await fetch(new URL(s.url).origin)).status, 404);
  assert.equal((await fetch(s.url + 'request', { method: 'POST' })).status, 403);
  assert.doesNotMatch(await (await fetch(s.url)).text(), /gol.mp4/);
  assert.equal(s.status().ip, undefined);
  const old = await s.access();
  const { code } = s.status();
  assert.match(await (await fetch(s.url, { headers: { cookie: old } })).text(), new RegExp(code));
  s.decide({ code: 'distinto', allow: true });
  assert.equal(s.status().approved, false);
  s.decide({ code, allow: false });
  const cookie = await s.access();
  const headers = { cookie };
  assert.equal((await fetch(s.url + 'play/0', { headers })).status, 404);
  s.decide({ code: s.status().code, allow: true });
  assert.equal((await fetch(s.url, { headers: { cookie: old } })).status, 403);
  assert.equal((await fetch(s.url + 'download/0')).status, 404);
  const html = await (await fetch(s.url, { headers })).text();
  assert.match(html, /acción &amp; gol.mp4/);
  assert.doesNotMatch(html, /otro.mp4/);
  for (const route of ['play/1','download/otro.mp4','play/0?path=otro.mp4','%2e%2e%2f'])
    assert.equal((await fetch(s.url + route, { headers })).status, 404);
});

test('Sirve el MP4 original, acepta saltos y rechaza un archivo cambiado', async t => {
  const s = await session(t);
  const cookie = await s.access();
  s.decide({ code: s.status().code, allow: true });
  const headers = { cookie };
  const head = await fetch(s.url + 'play/0', { headers, method: 'HEAD' });
  assert.equal(head.headers.get('content-length'), '10');
  assert.equal(head.headers.get('accept-ranges'), 'bytes');
  const download = await fetch(s.url + 'download/0', { headers });
  assert.match(download.headers.get('content-disposition'), /^attachment;/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), content);
  for (const [range, expected] of [['bytes=2-5','2345'],['bytes=7-','789'],['bytes=-2','89']]) {
    const part = await fetch(s.url + 'play/0', { headers: { cookie, range } });
    assert.equal(part.status, 206);
    assert.equal(await part.text(), expected);
  }
  for (const range of ['bytes=10-', 'bytes=3-1', 'bytes=-0', 'bytes=2-4,6-7'])
    assert.equal((await fetch(s.url + 'play/0', { headers: { cookie, range } })).status, 416);
  await writeFile(s.path, 'changed');
  assert.equal((await fetch(s.url + 'download/0', { headers })).status, 410);
  s.stop();
  await assert.rejects(fetch(s.url));
});

test('El enlace vence por inactividad y el servidor se apaga una sola vez', async t => {
  const { files } = await fixture(t);
  let ends = 0;
  const s = await listen({ adapter: local, files, timeout: 50, onEnd: () => ends++ });
  t.after(s.stop);
  await delay(125);
  assert.equal(ends, 1);
  await assert.rejects(fetch(s.info.url));
  s.stop();
  assert.equal(ends, 1);
});
