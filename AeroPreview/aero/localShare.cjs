'use strict';

const { createServer } = require('node:http');
const { randomBytes, randomInt } = require('node:crypto');
const { networkInterfaces } = require('node:os');
const { BlockList } = require('node:net');
const { open, realpath, lstat } = require('node:fs/promises');
const { basename, relative, sep, join } = require('node:path');
const { fileURLToPath } = require('node:url');
const { pipeline } = require('node:stream/promises');
const qrcode = require('qrcode-generator');
const { page, gallery } = require('./sharePage.cjs');

const privateIP = /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/;
const secret = () => randomBytes(24).toString('base64url');

function adapters(interfaces = networkInterfaces()) {
  return Object.entries(interfaces).flatMap(([name, rows]) =>
    rows.filter(r => !r.internal && r.family === 'IPv4' && privateIP.test(r.address) && r.cidr)
      .map(({ address, cidr }) => ({ name, address, cidr })));
}

// Resolve only IDs already indexed by the Electron library. Reject redirects out of
// the export tree, including a Windows junction replacing an account/game folder.
async function snapshot(root, movie, ids) {
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some(id => typeof id !== 'string'))
    throw Error('Selección inválida');
  const base = await realpath(root);
  const files = [];
  for (const id of new Set(ids)) {
    const path = fileURLToPath(await movie(id));
    const parts = relative(root, path).split(sep);
    if (parts.length !== 3 || !parts.slice(0, 2).every(p => /^\d+$/.test(p)) ||
        !/\.mp4$/i.test(parts[2]) || await realpath(path) !== join(base, ...parts))
      throw Error('Ruta inválida');
    const stat = await lstat(path);
    if (!stat.isFile() || !stat.size) throw Error('Archivo inválido');
    files.push({ path, name: basename(path), size: stat.size, stat });
  }
  return files;
}

function interval(range, size) {
  if (!range) return [0, size - 1];
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return null;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  return start <= end ? [start, end] : null;
}

async function sendVideo(req, res, file, download, active) {
  const { path, size, stat } = file;
  const range = interval(req.headers.range, size);
  res.setHeader('Accept-Ranges', 'bytes');
  if (!range) return res.writeHead(416, { 'Content-Range': 'bytes */' + size }).end();
  const [start, end] = range;
  const handle = await open(path, 'r');
  try {
    const current = await handle.stat();
    if (!current.isFile() || ['dev','ino','size','mtimeMs'].some(key => current[key] !== stat[key]))
      return res.writeHead(410).end();
    if (res.destroyed) return;
    const disposition = download ? 'attachment' : 'inline';
    const filename = encodeURIComponent(file.name).replaceAll("'", '%27');
    res.setHeader('Content-Disposition', disposition + "; filename*=UTF-8''" + filename);
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('Content-Length', end - start + 1);
    if (req.headers.range) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
    res.writeHead(req.headers.range ? 206 : 200);
    if (req.method === 'HEAD') return res.end();
    const stream = handle.createReadStream({ start, end });
    active.set(stream, { download, length: end - start + 1 });
    try { await pipeline(stream, res); }
    finally { active.delete(stream); }
  } finally { await handle.close(); }
}

// A session authorizes one browser. A QR scanner's speculative GET never pairs it.
async function listen({ adapter, files, timeout = 600000, onEnd = () => {} }) {
  const { address, cidr } = adapter;
  const subnet = new BlockList();
  subnet.addSubnet(address, Number(cidr.split('/')[1]));
  const prefix = '/' + secret() + '/';
  const active = new Map();
  let peer, host, timer, stopped = false;

  function stop() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    server.close();
    server.closeAllConnections();
    onEnd();
  }
  function touch() {
    clearTimeout(timer);
    timer = setTimeout(() => active.size ? touch() : stop(), timeout);
    timer.unref();
  }
  function status() {
    const download = [...active].find(([, item]) => item.download);
    return {
      ip: peer?.ip, code: peer?.code, approved: !!peer?.approved,
      progress: download ? Math.floor(download[0].bytesRead * 100 / download[1].length) : null
    };
  }
  function decide({ code, allow }) {
    if (!peer || peer.approved || peer.code !== code) return;
    if (allow === true) peer.approved = true;
    else peer = null;
    touch();
  }

  async function handle(req, res) {
    const ip = req.socket.remoteAddress;
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy',
      "default-src 'none'; media-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    const html = (body, code = 200) => res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
    if (stopped || !subnet.check(ip) || req.headers.host !== host || !req.url.startsWith(prefix))
      return res.writeHead(404).end();
    const route = req.url.slice(prefix.length);
    if (route === 'request' && req.method === 'POST') {
      if (req.headers.origin !== 'http://' + host || peer) return res.writeHead(403).end();
      peer = { ip, code: String(randomInt(100000, 1000000)), cookie: 'sh=' + secret(), approved: false };
      res.setHeader('Set-Cookie', peer.cookie + '; HttpOnly; SameSite=Strict; Path=' + prefix);
      return res.writeHead(303, { Location: prefix }).end();
    }
    if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405).end();
    const paired = peer && peer.ip === ip && req.headers.cookie?.split(/;\s*/).includes(peer.cookie);
    if (!route) {
      if (!peer) return html(page(`<h1>Recibir clips</h1><article><p>Solicita acceso y confirma el código en tu PC.</p>
        <form method="post" action="request"><button>Solicitar acceso</button></form></article>`));
      if (!paired) return html(page('<h1>Sesión ocupada</h1><p>Solicita un nuevo enlace al PC.</p>'), 403);
      if (!peer.approved) return html(page(`<h1>Confirma en el PC</h1><article>
        <strong>${peer.code}</strong><p>Comprueba que el código coincida y pulsa Permitir en Steam Highlights.</p></article>`, true));
      touch();
      return html(gallery(files));
    }
    const match = /^(play|download)\/(\d+)$/.exec(route);
    if (!paired || !peer.approved || !match || !files[match[2]]) return res.writeHead(404).end();
    touch();
    await sendVideo(req, res, files[match[2]], match[1] === 'download', active);
    if (!stopped) touch();
  }

  const server = createServer({ headersTimeout: 10000, requestTimeout: 15000 }, (req, res) => {
    handle(req, res).catch(() => {
      if (res.headersSent) res.destroy();
      else res.writeHead(410).end();
    });
  });
  server.maxConnections = 24;
  server.setTimeout(60000, socket => socket.destroy());
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, address, resolve);
  });
  server.on('error', stop);
  host = address + ':' + server.address().port;
  const url = 'http://' + host + prefix;
  try {
    const qr = qrcode(0, 'M');
    qr.addData(url);
    qr.make();
    const image = qr.createDataURL(5);
    touch();
    return { stop, status, decide, info: { url, image, bytes: files.reduce((n, f) => n + f.size, 0) } };
  } catch (error) { stop(); throw error; }
}

module.exports = { adapters, snapshot, listen };
