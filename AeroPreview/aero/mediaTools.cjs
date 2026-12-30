'use strict';
const {execFile} = require('node:child_process');
const {promisify} = require('node:util');
const {createHash} = require('node:crypto');
const {createReadStream, createWriteStream} = require('node:fs');
const {mkdir, mkdtemp, stat, lstat, rename, rm} = require('node:fs/promises');
const {join, isAbsolute, delimiter} = require('node:path');
const {pipeline} = require('node:stream/promises');
const {setEnvironmentData} = require('node:worker_threads');

const exec = promisify(execFile);
const build = 'ffmpeg-9.1-essentials_build';
const source = 'https://github.com/GyanD/codexffmpeg/releases/download/9.1/' + build + '.zip';
const size = 119467219;
const digest = 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd';
const hashes = {
  ffmpeg: 'ed8f66cb877087a96f5bbb40a2944f0e764f2ad8870d5cb647360d912e62bc07',
  ffprobe: 'df0199f606faa88e9ad192732a7c3987acfb647663534c297772e17730611a08'
};
const toolsAt = dir => ({ffmpeg:join(dir,'ffmpeg.exe'),ffprobe:join(dir,'ffprobe.exe')});

async function checkPair(pair, execute = exec) {
  const check = async (file, option, pattern) => {
    const {stdout} = await execute(file, ['-hide_banner',option], {windowsHide:true,timeout:8000});
    return [pattern].flat().every(expression => expression.test(stdout));
  };
  try {
    const results = await Promise.all([
      check(pair.ffprobe,'-version',/^ffprobe version /m),
      check(pair.ffmpeg,'-demuxers',/^\s*D\s+dash\s/m),
      check(pair.ffmpeg,'-encoders',[/\blibx264\s/,/\baac\s/])
    ]);
    return results.every(Boolean);
  } catch { return false; }
}

async function findSystem(path, probe = checkPair) {
  const found = {ffmpeg:[],ffprobe:[]};
  for (const entry of new Set(path.split(delimiter))) {
    const dir = entry.trim().replace(/^"(.+)"$/, '$1');
    if (!isAbsolute(dir) || dir.startsWith('\\\\')) continue;
    const pair = toolsAt(dir);
    for (const key of Object.keys(pair)) {
      if (await stat(pair[key]).then(s=>s.isFile(),()=>false)) found[key].push(pair[key]);
    }
    if (found.ffmpeg.at(-1)===pair.ffmpeg && found.ffprobe.at(-1)===pair.ffprobe && await probe(pair)) return pair;
  }
  const pair = {ffmpeg:found.ffmpeg[0],ffprobe:found.ffprobe[0]};
  return pair.ffmpeg && pair.ffprobe && await probe(pair) ? pair : null;
}

async function verifiedPair(dir) {
  const pair = toolsAt(join(dir,'bin'));
  try {
    for (const key of Object.keys(hashes)) {
      if (!(await lstat(pair[key])).isFile()) return null;
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(pair[key])) hash.update(chunk);
      if (hash.digest('hex')!==hashes[key]) return null;
    }
    return pair;
  } catch { return null; }
}

// Electron's net.fetch may return an empty Response.url. Track each HTTPS hop before following it.
function requestArchive(net, url, {signal, credentials}) {
  return new Promise((resolve,reject)=>{
    signal.throwIfAborted();
    if (new URL(url).protocol!=='https:') throw Error('HTTPS required');
    const request=net.request({url,credentials,redirect:'manual'});
    let redirects=0;
    let body;
    const fail=error=>{
      reject(error);
      if (body && !body.destroyed) body.destroy(error);
    };
    const stop=error=>{
      fail(error);
      request.abort();
    };
    const cancel=()=>stop(signal.reason);
    signal.addEventListener('abort',cancel,{once:true});
    request.on('close',()=>signal.removeEventListener('abort',cancel));
    request.on('error',fail);
    request.on('redirect',(_status,_method,target)=>{
      try {
        if (++redirects>5 || new URL(target).protocol!=='https:') throw Error('Invalid redirect');
        url=target;
        request.followRedirect();
      } catch (error) { stop(error); }
    });
    request.once('response',response=>{
      if (response.statusCode!==200) {
        stop(Object.assign(Error('Download unavailable'),{code:'HTTP_'+response.statusCode}));
        return;
      }
      body=response;
      response.once('aborted',()=>fail(Error('Download interrupted')));
      resolve({url,ok:true,body});
    });
    request.end();
  });
}

function setupLocation(app, testMode) {
  if (testMode) return {root:join(app.getPath('temp'),'SteBatch-Test-0.4.11','bin'),path:''};
  return {
    root:join(process.env.LOCALAPPDATA || join(app.getPath('home'),'AppData','Local'),'Ste-Batch','bin'),
    path:process.env.PATH || ''
  };
}

async function download(file, fetcher, signal, progress) {
  const response = await fetcher(source,{signal,credentials:'omit'});
  if (!response.ok || !response.body || new URL(response.url).protocol!=='https:') {
    throw Error('Download unavailable');
  }
  let received=0;
  const hash=createHash('sha256');
  await pipeline(response.body, async function* (chunks) {
    for await (const chunk of chunks) {
      received+=chunk.length;
      if (received>size) throw Error('Unexpected archive size');
      hash.update(chunk);
      progress(received/size);
      yield chunk;
    }
  }, createWriteStream(file,{flags:'wx'}), {signal});
  if (received!==size || hash.digest('hex')!==digest) throw Error('Archive verification failed');
}

// The fixed archive is verified before extraction. Only the two tools and their license are extracted.
async function install({root,fetcher,signal,progress=()=>{},stage=()=>{},probe=checkPair,tar}) {
  stage("preparación del directorio");
  await mkdir(root,{recursive:true});
  const temp=await mkdtemp(join(root,'.download-'));
  const folder=join(root,build);
  try {
    const archive=join(temp,'tools.zip');
    stage("descarga y verificación del ZIP");
    await download(archive,fetcher,signal,progress);
    stage("extracción con tar.exe");
    await exec(tar,['-xf',archive,'-C',temp,build+'/bin/ffmpeg.exe',build+'/bin/ffprobe.exe',build+'/LICENSE'],
      {windowsHide:true,timeout:120000,signal});
    const staged=join(temp,build);
    stage("verificación de los ejecutables");
    const pair=await verifiedPair(staged);
    if (!pair) throw Error('Binary verification failed');
    stage("comprobación de DASH, H.264, AAC y FFprobe");
    if (!await probe(pair)) throw Error('Unsupported FFmpeg build');
    signal.throwIfAborted();
    stage("instalación local");
    // A concurrent launch may already have installed the same release.
    const existing=await verifiedPair(folder);
    if (existing) {
      if (await probe(existing)) return existing;
      throw Error('Existing tools cannot run');
    }
    // Keep unexpected contents outside the temporary directory so a repair never deletes user files.
    const previous=folder + '.backup-' + temp.slice(-6);
    signal.throwIfAborted();
    try {
      if (!(await lstat(folder)).isDirectory()) throw Error('Invalid installation directory');
      await rename(folder,previous);
    } catch (error) { if (error.code!=='ENOENT') throw error; }
    try {
      await rename(staged,folder);
    } catch (error) {
      const other=await verifiedPair(folder);
      if (other) return other;
      await rename(previous,folder).catch(()=>{});
      throw error;
    }
    return toolsAt(join(folder,'bin'));
  } finally {
    await rm(temp,{recursive:true,force:true,maxRetries:4});
  }
}

async function ensureTools(options) {
  const {root,path,ask,probe=checkPair}=options;
  const local=await verifiedPair(join(root,build));
  if (local && await probe(local)) return local;
  const system=await findSystem(path,probe);
  if (system) return system;
  if (!await ask()) return null;
  return install(options);
}

async function prepareWindowsTools(win, {app, BrowserWindow, dialog, net}) {
  const controller = new AbortController();
  let progress;
  let step='detección de herramientas';
  const testMode=process.argv.includes('--sh-test-media-tools');
  // Workers inherit the resolved paths. A declined download must never fall back to an unknown executable.
  setEnvironmentData('ste-batch.tools',null);
  try {
    const pair = await ensureTools({
      ...setupLocation(app,testMode),
      stage:value=>{ step=value; },
      tar:join(process.env.SystemRoot || 'C:\\Windows','System32','tar.exe'),
      fetcher:(url,options)=>requestArchive(net,url,options),
      signal:AbortSignal.any([controller.signal,AbortSignal.timeout(600000)]),
      progress:value=>{ if (progress && !progress.isDestroyed()) progress.setProgressBar(value); },
      ask:async()=>{
        const choice=await dialog.showMessageBox({
          type:'question',title:'Ste-Batch Highlights',message:'¿Descargar FFmpeg y FFprobe para exportar clips?',
          detail:(testMode?'Modo de prueba. Se omiten las herramientas instaladas. ':'')+'No encontramos una instalación compatible. Descargaremos 114 MiB desde GyanD en GitHub y verificaremos la versión 9.1. Solo se instalará para tu usuario. Si lo omites, podrás explorar la biblioteca y volver a intentarlo al abrir la app.',
          buttons:['Descargar','Ahora no'],defaultId:0,cancelId:1
        });
        if (choice.response!==0) return false;
        progress=new BrowserWindow({parent:win,width:500,height:215,resizable:false,autoHideMenuBar:true,
          title:'Ste-Batch Highlights',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
        progress.on('closed',()=>controller.abort());
        await progress.loadFile(join(__dirname,'../ui/tools.html'));
        return true;
      }
    });
    if (pair) setEnvironmentData('ste-batch.tools',pair);
  } catch (error) {
    const code=String(error?.code || error?.message?.match(/net::(ERR_[A-Z_]+)/)?.[1] || error?.name || '');
    const suffix=/^[A-Za-z0-9_-]{1,48}$/.test(code) ? ' ('+code+')' : '';
    if (!controller.signal.aborted) await dialog.showMessageBox({
      type:'warning',title:'Ste-Batch Highlights',message:'No se pudieron instalar las herramientas multimedia.',
      detail:'Etapa de '+step+suffix+'.\nPuedes usar la biblioteca sin exportar. Revisa la conexión y el espacio disponible, o instala FFmpeg con soporte DASH y FFprobe en PATH. Vuelve a abrir la app para reintentar.'
    });
  } finally {
    if (progress && !progress.isDestroyed()) progress.destroy();
  }
}

module.exports={requestArchive,setupLocation,prepareWindowsTools,ensureTools,verifiedPair,install,checkPair,build,source};
