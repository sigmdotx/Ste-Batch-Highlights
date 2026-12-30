'use strict';

const escape = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function page(content, refresh = false) {
  return `<!doctype html>
<html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
${refresh ? '<meta http-equiv="refresh" content="3">' : ''}
<title>Steam Highlights · Red local</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;color:#eef6ff;background:radial-gradient(ellipse at 90% 0,#163a49,transparent 56%),#0b121d;font:16px/1.45 system-ui,sans-serif;color-scheme:dark}
main{width:min(100%,680px);padding:32px 18px;margin:auto}header,footer{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}
header{font-weight:700;letter-spacing:-.5px}span,strong{color:#72eace}small,p{color:#b8c9da}small{font-weight:500;letter-spacing:0}
h1{font-size:1.6rem;line-height:1.2;letter-spacing:-.04em;margin:36px 0 16px}
article{border:1px solid #344656;background:#142230e6;border-radius:18px;padding:16px;margin-bottom:18px;box-shadow:0 10px 36px #0002}
h2{font-size:1rem;margin:0 0 12px;overflow-wrap:anywhere}video{display:block;width:100%;max-height:55vh;aspect-ratio:16/9;border-radius:10px;background:#05080d;margin-bottom:14px}
a,button{font:600 .95rem system-ui,sans-serif;color:#0a2b2a;background:#72eace;border:0;padding:13px 18px;border-radius:10px;text-decoration:none;cursor:pointer}
strong{display:block;font-size:2.25rem;letter-spacing:.18em;font-variant-numeric:tabular-nums}
</style></head><body><main><header><div>Steam <span>Highlights</span></div><small>Red local</small></header>
${content}</main></body></html>`;
}

function gallery(files) {
  const cards = files.map(({name, size}, i) => `<article>
    <h2>${escape(name)}</h2>
    <video controls playsinline preload="${i < 3 ? 'metadata' : 'none'}" src="play/${i}"></video>
    <footer><small>MP4 · ${(size / 1048576).toFixed(1)} MB</small>
    <a href="download/${i}" download>Descargar MP4</a></footer>
  </article>`).join('');
  return page(`<h1>Clips compartidos (${files.length})</h1>${cards}
    <p>Si tu navegador no reproduce un video, descarga el MP4 y ábrelo con tu reproductor.</p>`);
}

module.exports = { page, gallery };
