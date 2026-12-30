'use strict';

// Load the compiled services from dist at the project root.
const { app, BrowserWindow, ipcMain, nativeTheme, shell, dialog } = require('electron');
// Packaged builds never enable development traces or DevTools through the environment.
if (app.isPackaged) delete process.env.STEAM_HIGHLIGHTS_DEBUG;
const {report}=require('../../dist/services/RuntimeLog.js');
const { join, isAbsolute } = require('node:path');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const { performance } = require('node:perf_hooks');
const { setTimeout: sleep } = require('node:timers/promises');

const screenPath = join(__dirname, '..', 'ui', 'index.html');
const canUseDwm = process.platform === 'win32' && Number(os.release().split('.')[2]) >= 22621;
const modes = new Set(['solid', 'acrylic', 'mica']);
let win, testing = false, mode = 'solid';

function verify(event) {
  if (!win || win.isDestroyed() || event.sender !== win.webContents ||
      event.senderFrame !== win.webContents.mainFrame ||
      event.senderFrame.url !== pathToFileURL(screenPath).href) {
    throw new Error('Origen no permitido');
  }
}

function applyMaterial(value) {
  if (!modes.has(value)) throw new Error('Material desconocido');
  mode = 'solid';
  if (canUseDwm && typeof win.setBackgroundMaterial === 'function') {
    try {
      win.setBackgroundMaterial(value === 'solid' ? 'none' : value);
      mode = value;
    } catch {
      // The opaque HTML layer keeps the window usable if DWM fails.
    }
  }
  return mode;
}

// Measure on demand to avoid idle monitoring timers.
async function sample() {
  if (testing || exporting) throw new Error('Operación en curso');
  testing = true;
  try {
    const logical = Math.max(1, os.cpus().length);
    const active = mode;
    const ensureValid = () => {
      if (win.isDestroyed() || !win.isFocused() || win.isMinimized() || active !== mode) {
        throw new Error('La ventana debe permanecer enfocada');
      }
    };
    await sleep(1500);
    ensureValid();
    let previous = app.getAppMetrics();
    const start = performance.now();
    let elapsedCpu = 0, memory = 0, memoryValid = true;
    for (let i=0; i<10; ++i) {
      await sleep(1000);
      ensureValid();
      const now = app.getAppMetrics();
      for (const processInfo of now) {
        const old = previous.find(x => x.pid === processInfo.pid);
        if (old) {
          const a = old.cpu.cumulativeCPUUsage, b = processInfo.cpu.cumulativeCPUUsage;
          if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('Faltan contadores de CPU');
          elapsedCpu += Math.max(0, b-a);
        }
        if (Number.isFinite(processInfo.memory.privateBytes)) memory += processInfo.memory.privateBytes;
        else memoryValid = false;
      }
      previous = now;
    }
    return {
      cpu:100 * elapsedCpu / ((performance.now()-start)/1000) / logical,
      memory:memoryValid ? memory/1024/10 : null
    };
  } finally {
    testing = false;
  }
}

const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const {readFile,rm}=require('node:fs/promises');
const run=promisify(execFile);
const windows=process.platform==='win32';
const project=join(__dirname,'..','..');
const loginOptions={path:process.execPath,args:app.isPackaged?[]:[__dirname]};
let backend, steamPath=null, exporting=false, loading=false, watcher=null, generation=0;
function loginEnabled(){
  if(!windows) return false;
  const options=app.getLoginItemSettings(loginOptions);
  return options.executableWillLaunchAtLogin??options.openAtLogin;
}

function monitor(enabled){
  clearTimeout(watcher);
  const version=++generation;
  if(!windows || !enabled) return;
  // Ignore games that were already running when the library opened.
  let previous;
  async function poll(){
    try {
      const reg=join(process.env.SystemRoot||'C:\\Windows','System32','reg.exe');
      const {stdout}=await run(reg,['query','HKCU\\Software\\Valve\\Steam','/v','RunningAppID'],
        {windowsHide:true,timeout:3000});
      const value=/RunningAppID\s+REG_DWORD\s+(0x[\da-f]+|\d+)/i.exec(stdout)?.[1];
      if(version!==generation) return;
      if(value) {
        const id=Number(value);
        const started=previous!==undefined && id>0 && id!==previous && id!==431960;
        previous=id;
        if(started && !win.isDestroyed()) {
          if(exporting || testing) win.webContents.send('game:busy');
          else win.webContents.send('game:started');
        }
      }
    } catch { /* Steam cerrado, clave ausente o no disponible. */ }
    if(version===generation && !win.isDestroyed()) watcher=setTimeout(poll,6000);
  }
  void poll();
}

// Store only the path selected in the native dialog. Leave the registry untouched.
const preference=()=>join(app.getPath('userData'),'steam-root-v1.json');
let initialized=false;
async function useAutomatic(){
  await rm(preference(),{force:true});
  initialized=true;
  steamPath=null;
  backend=null;
}
async function library(){
  if(!initialized) {
    try {
      const {root}=JSON.parse(await readFile(preference(),'utf8'));
      if(typeof root==='string' && isAbsolute(root))steamPath=root;
    } catch(e){if(e.code!=='ENOENT')report('warn','preference',e);}
    initialized=true;
  }
  if(!backend) {
    const {createLibrary}=await import('./library.mjs');
    const {createThumbnailCache}=await import('../../dist/services/ThumbnailCacheService.js');
    const {nativeImage}=require('electron');
    const thumbnails=createThumbnailCache((source,width)=>{
      const image=nativeImage.createFromBuffer(source);
      if(image.isEmpty()||image.getSize().width<=width)return null;
      return image.resize({width,quality:'best'}).toPNG();
    });
    backend=createLibrary(join(app.getPath('videos'),'Steam Highlights'),steamPath,thumbnails);
  }
  return backend;
}

function registerLibrary(){
  // RecordingIndexService locates src/proto relative to process.cwd().
  process.chdir(project);
  const handle=(name,action)=>ipcMain.handle(name,async(event,value)=>{
    verify(event);
    try { return await action(value); }
    catch(error) {
      report('error','operation',error);
      if(name==='clips:action') throw Error('Comprueba los MP4 seleccionados y actualiza la biblioteca.');
      if(name.startsWith('share:')) throw Error('Comprueba la red privada y actualiza la lista de MP4 exportados.');
      const known=[
        'La grabación cambió. Actualiza la biblioteca y revisa el intervalo.',
        'La grabación cambió. Vuelve a revisar la sesión.',
        'El evento ya no tiene audio y video continuos.',
        'No se pudo registrar la preferencia. Revisa las aplicaciones de inicio de Windows.'
      ];
      if(known.includes(error?.message)) throw new Error(error.message);
      if(error.code==='ERR_MODULE_NOT_FOUND') throw new Error('Faltan módulos. Ejecuta npm run build en la raíz y reinicia Electron.');
      if(name==='library:play'||name==='library:segment')throw Error('No se pudo leer DASH. Vuelve a abrir la sesión o actualiza la biblioteca.');
      if(name==='library:save') throw new Error('No se completó la exportación. Comprueba los fragmentos, FFmpeg, FFprobe y el espacio disponible.');
      throw new Error('No se pudo completar la operación. Actualiza la biblioteca y revisa la terminal.');
    }
  });
  async function exclusive(fn, allowDuringExport=false) {
    if(loading || (exporting && !allowDuringExport)) throw Error('Ocupado');
    loading=true;
    try {return await fn();} finally {loading=false;}
  }
  const share = require('./localShare.cjs');
  let sharing, revision = 0;
  function stopSharing() {
    revision++;
    sharing?.stop();
    sharing = null;
  }
  const {clipAction}=require('./clipActions.cjs');
  handle('clips:action',request=>exclusive(async()=>{
    if(sharing||testing)throw Error('Ocupado');
    const confirm=async names=>{
      const {response}=await dialog.showMessageBox(win,{
        type:'warning',title:'Eliminar clips exportados',
        message:names.length===1?'¿Mover este clip a la papelera?':`¿Mover ${names.length} clips a la papelera?`,
        detail:names.slice(0,5).join('\n')+(names.length>5?`\n… y ${names.length-5} más`:'')+
          '\n\nSe conservarán las grabaciones originales de Steam.',
        buttons:['Cancelar','Mover a la papelera'],defaultId:0,cancelId:0
      });
      return response===1;
    };
    return clipAction({root:join(app.getPath('videos'),'Steam Highlights'),
      movie:(await library()).movie,shell,confirm},request);
  },request.action!=='trash'));
  handle('share:networks', () => share.adapters());
  handle('share:start', async ({ address, ids }) => {
    stopSharing();
    const version = revision;
    const adapter = share.adapters().find(row => row.address === address);
    if (!adapter) throw Error('Red no disponible');
    const root = join(app.getPath('videos'), 'Steam Highlights');
    const files = await share.snapshot(root, (await library()).movie, ids);
    if (version !== revision) return;
    const session = await share.listen({
      adapter, files, onEnd: () => { if (version === revision) sharing = null; }
    });
    if (version !== revision) return session.stop();
    sharing = session;
    return session.info;
  });
  handle('share:status', () => sharing?.status());
  handle('share:decide', choice => sharing?.decide(choice));
  handle('share:stop', stopSharing);
  win.on('closed', stopSharing);
  win.webContents.on('render-process-gone', stopSharing);
  win.webContents.on('did-start-navigation', stopSharing);

  const {compactImages}=require('./artwork.cjs');
  handle('library:list',known=>exclusive(async()=>{
    const data=await (await library()).catalog();
    compactImages(data.games,'image',known?.covers);
    compactImages(data.games,'steamIcon',known?.icons);
    compactImages(data.profiles,'photo',known?.avatars);
    return data;
  }));
  handle('library:review',id=>exclusive(async()=>(await library()).review(id),true));
  handle('library:closeReview',id=>{
    backend?.closeReview(id);
  });
  let fetching=false;
  handle('library:frame',async request=>{
    if(fetching||testing)return null;
    fetching=true;
    try {return await (await library()).frame(request);}
    catch(error){if(process.env.STEAM_HIGHLIGHTS_DEBUG==='1')report('warn','frame',error);return null;}
    finally{fetching=false;}
  });
  handle('library:open',id=>exclusive(async()=>(await library()).open(id),true));
  handle('library:preview',async request=>(await library()).preview(request));
  handle('library:previewMany',async requests=>(await library()).previewMany(requests));
  handle('library:card',async id=>(await library()).card(id));
  handle('library:thumbnail',async id=>(await library()).thumbnail(id));
  handle('library:movie',async id=>(await library()).movie(id));
  handle('library:automatic',()=>exclusive(()=>useAutomatic()));
  handle('library:play',request=>exclusive(async()=>(await library()).play(request),true));
  handle('library:metrics',()=>{
    const rows=app.getAppMetrics().map(x=>({pid:x.pid,type:x.type,seconds:x.cpu.cumulativeCPUUsage}));
    return {rows,now:performance.now(),logical:Math.max(1,os.cpus().length),decode:app.getGPUFeatureStatus().video_decode};
  });
  handle('library:segment',query=>backend?.segment(query));
  handle('library:release',token=>backend?.release(token));
  handle('library:save',async requests=>{
    if(exporting || loading || testing)throw Error('Ocupado');
    exporting=true;
    try {
      const api=await library();
      const results=await api.saveMany(requests,(done,total)=>{
        if(!win.isDestroyed()&&!win.webContents.isDestroyed())
          win.webContents.send('export:progress',done,total);
      });
      const clips=results.some(row=>row.ok)
        ? await api.exportedClips(requests[0].sessionId).catch(()=>null) : null;
      return {results,clips};
    } finally { exporting=false; }
  });
  handle('library:profiles',async known=>{
    const rows=await (await library()).profiles();
    return compactImages(rows,'photo',known);
  });
  handle('windows:get',()=>({windows,login:loginEnabled(),maximized:win.isMaximized()}));
  handle('windows:minimize',()=>win.minimize());
  // Skip eviction on quick restores. Chromium throttles hidden renderer timers.
  let trimTimer;
  const cancelTrim=()=>clearTimeout(trimTimer);
  win.on('restore',cancelTrim);
  win.on('closed',cancelTrim);
  win.on('minimize',()=>{
    cancelTrim();
    trimTimer=setTimeout(()=>{
      if(!win.isDestroyed()&&win.isMinimized()&&!win.webContents.isDestroyed()){
        win.webContents.send('windows:trim');
      }
    },1500);
  });
  handle('windows:toggle',()=>{if(win.isMaximized())win.unmaximize();else win.maximize();});
  for(const name of ['maximize','unmaximize'])win.on(name,()=>{
    if(!win.isDestroyed())win.webContents.send('windows:state',win.isMaximized());
  });
  handle('windows:login',enabled=>{
    if(!windows || typeof enabled!=='boolean') throw Error('Opción no disponible');
    app.setLoginItemSettings({...loginOptions,name:'SteamHighlightsLibrary',openAtLogin:enabled,enabled});
    const actual=loginEnabled();
    if(actual!==enabled) throw Error('No se pudo registrar la preferencia. Revisa las aplicaciones de inicio de Windows.');
    return actual;
  });
  handle('windows:monitor',enabled=>{
    if(typeof enabled!=='boolean') throw Error('Opción no válida');
    monitor(enabled);
  });
  handle('windows:close',()=>{
    if(!testing) win.close();
  });
  win.on('close',event=>{
    if(exporting) {
      event.preventDefault();
      win.webContents.send('game:busy');
    }
  });
  win.on('closed',()=>monitor(false));
}

app.whenReady().then(async () => {
  nativeTheme.themeSource = 'dark';
  const coverMode = process.argv.includes('--sh-cover=steam') ? 'steam' : process.env.STEAM_HIGHLIGHTS_COVER;
  const coverArgs = ['steam', 'fixed'].includes(coverMode) ? ['--sh-cover=' + coverMode] : [];
  win = new BrowserWindow({
    frame:!windows,
    width:1480, height:932, minWidth:960, minHeight:650, show:false,
    title:'Ste-Batch Highlights', autoHideMenuBar:true,
    icon:join(__dirname,'..','ui','assets',windows?'ste-batch.ico':'logo.png'),
    ...(canUseDwm ? {backgroundMaterial:'acrylic'} : {backgroundColor:'#0d1118'}),
    webPreferences:{
      additionalArguments:coverArgs,
      preload:join(__dirname,'preload.cjs'), contextIsolation:true,
      nodeIntegration:false, sandbox:true, backgroundThrottling:true
    }
  });
  win.webContents.setWindowOpenHandler(() => ({action:'deny'}));
  win.webContents.on('will-navigate',event=>event.preventDefault());
  ipcMain.handle('appearance:set', (event,value) => {
    verify(event);
    if (testing) throw new Error('Prueba en curso');
    return applyMaterial(value);
  });
  ipcMain.handle('appearance:sample',event=>{ verify(event); return sample(); });
  if (windows && process.arch==='x64') {
    await require('./mediaTools.cjs').prepareWindowsTools(win,require('electron'));
  }
  registerLibrary();
  win.once('ready-to-show',()=>win.show());
  await win.loadFile(screenPath);
  if(process.env.STEAM_HIGHLIGHTS_DEBUG==='1')console.info('[DASH] Estado general GPU de Chromium',app.getGPUFeatureStatus().video_decode);
  if(process.env.STEAM_HIGHLIGHTS_DEBUG==='1')win.webContents.openDevTools({mode:'detach'});
}).catch(error=>{report('error','desktop',error);app.quit()});
app.on('window-all-closed',()=>app.quit());
