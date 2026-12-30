'use strict';
// Run through npm only. Normal app startup never loads this file.
const {mkdtempSync,rmSync,writeFileSync,existsSync,copyFileSync}=require('node:fs');
const {tmpdir}=require('node:os');
const {join,resolve}=require('node:path');
const {spawnSync}=require('node:child_process');
const {setTimeout:wait}=require('node:timers/promises');
const {cpuUsage,allocations,windowsCounters}=require('./gpuMetrics.cjs');

if(!process.versions.electron){
  const electron=require('electron');
  const out=join(tmpdir(),'steam-highlights-gpu-'+Date.now()+'.jsonl');
  console.log('Prueba automática con dos inicios y dos minimizaciones de 120 s. Deja que la ventana se restaure sola.');
  for(const mode of ['default','software']){
    const profile=mkdtempSync(join(tmpdir(),'steam-gpu-'));
    try{
      const result=spawnSync(electron,[__filename],{
        stdio:'inherit',env:{...process.env,SH_GPU_PROFILE:profile,SH_GPU_MODE:mode,SH_GPU_LOG:out}
      });
      if(result.error)throw result.error;
      if(result.status!==0)process.exitCode=1;
    }finally{rmSync(profile,{recursive:true,force:true,maxRetries:5});}
  }
  console.log('Mediciones locales en %TEMP%',require('node:path').basename(out));
}else{
  const {app}=require('electron');
  const {SH_GPU_PROFILE:profile,SH_GPU_MODE:mode,SH_GPU_LOG:out}=process.env;
  if(!profile||!out||!['default','software'].includes(mode))throw Error('Ejecuta npm run diagnostics:gpu');
  if(mode==='software')app.disableHardwareAcceleration();
  app.setPath('userData',profile);
  app.commandLine.appendSwitch('mute-audio');
  const root=process.env.STEAM_HIGHLIGHTS_TEST_ROOT;
  const saved=join(app.getPath('appData'),'steam-highlights-aero','steam-root-v1.json');
  const config=join(profile,'steam-root-v1.json');
  if(root)writeFileSync(config,JSON.stringify({root:resolve(root)}));
  else if(existsSync(saved))copyFileSync(saved,config);

  const emit=(phase,values)=>{
    const line=JSON.stringify({mode,phase,...values});
    writeFileSync(out,line+'\n',{flag:'a'});
    console.log(line);
  };

  app.once('browser-window-created',(_,win)=>{
    const wc=win.webContents,cdp=wc.debugger;
    const js=expr=>wc.executeJavaScript(expr,true);
    const send=(method,params)=>cdp.sendCommand(method,params);
    const gpuPid=()=>app.getAppMetrics().find(p=>p.type==='GPU')?.pid;
    let decoder=null,trace=null;
    async function until(expr,timeout=20000){
      const end=performance.now()+timeout;
      do{
        if(await js(expr))return;
        await wait(100);
      }while(performance.now()<end);
      throw Error('No se completó la fase de prueba.');
    }

    cdp.on('message',(_,method,data)=>{
      if(method==='Media.playerPropertiesChanged'){
        const fields=Object.fromEntries(data.properties.map(({name,value})=>[name,value]));
        if(fields.kVideoDecoderName)decoder=fields.kVideoDecoderName;
      }
      if(method==='Tracing.dataCollected'&&trace){
        for(const e of data.value){
          const rows=e.args?.dumps?.allocators;
          if(e.pid===trace.pid&&rows&&rows.gpu)trace.memory=allocations(rows);
        }
      }
      if(method==='Tracing.tracingComplete')trace?.done();
    });

    async function sampleMemory(phase,withWindows=false){
      const pid=gpuPid();
      const counters=withWindows?windowsCounters(pid,1):null;
      const finished=Promise.withResolvers();
      trace={pid,done:finished.resolve,memory:null};
      await send('Tracing.start',{categories:'-*,disabled-by-default-memory-infra',transferMode:'ReportEvents'});
      const result=await send('Tracing.requestMemoryDump',{levelOfDetail:'detailed',deterministic:false});
      await send('Tracing.end');
      await Promise.race([finished.promise,wait(8000).then(()=>{throw Error('No se recibió la traza.');})]);
      const metrics=app.getAppMetrics();
      const privateMiB=metrics.every(m=>Number.isFinite(m.memory.privateBytes))?
        +(metrics.reduce((sum,m)=>sum+m.memory.privateBytes,0)/1024).toFixed(1):null;
      emit(phase,{gpuMetrics:result.success?trace.memory:null,privateMiB,windows:await counters});
      trace=null;
    }

    async function measure(phase,exercise){
      const counters=windowsCounters(gpuPid());
      const before=app.getAppMetrics(),start=performance.now();
      const details=await exercise();
      const after=app.getAppMetrics(),seconds=(performance.now()-start)/1000;
      emit(phase,{seconds:+seconds.toFixed(2),...cpuUsage(before,after,seconds),...details,
        windows:await counters});
    }

    async function compareMaterial(material){
      await js('showMaterial('+JSON.stringify(material)+')');
      if(await js('activeMode')!==material){
        emit(material,{available:false});
        return;
      }
      await wait(1000);
      const points=await js(`[...document.querySelectorAll('.hero button')].map(el=>{
        const r=el.getBoundingClientRect();return {x:Math.round(r.x+18),y:Math.round(r.y+12)};
      })`);
      if(points.length<2)throw Error('Faltan botones de biblioteca.');
      await measure(material+'-idle',async()=>{await wait(7000);});
      await measure(material+'-motion',async()=>{
        for(let i=0;i<70;i++){
          wc.sendInputEvent({type:'mouseMove',...points[i%2]});
          await wait(100);
        }
      });
      wc.sendInputEvent({type:'mouseMove',x:1,y:1});
    }

    async function test(){
      cdp.attach('1.3');
      await send('Media.enable');
      await until("!loading && (!!$('heroArt') || !!$('dialog')?.open || !games.length)",90000);
      const status=app.getGPUFeatureStatus();
      const gpu=await app.getGPUInfo('complete').catch(()=>null);
      emit('environment',{os:process.platform,electron:process.versions.electron,
        compositor:status.gpu_compositing,renderer:gpu?.auxAttributes?.glRenderer??gpu?.auxAttributes?.gl_renderer??null,
        device:gpu?.gpuDevice?.find(d=>d.active)?.deviceString??null,
        videoDecode:status.video_decode});
      if(!await js("!!document.querySelector('.hero [data-act=session]')"))throw Error('Se requiere una biblioteca con grabaciones disponibles.');
      await until("$('heroArt')?.complete");
      // Keep the same cover for both backgrounds without saving the preference.
      await js('stopPreviews()');
      await sampleMemory('library');
      for(const material of (mode==='default'?['solid','acrylic']:['acrylic','solid'])){
        await compareMaterial(material);
      }
      await js("showMaterial('solid')");
      await js("document.querySelector('.hero [data-act=session]').click()");
      await until("!!cutReady||$('dialog').open");
      const available=await js(`(()=>{
        const range=current?.ranges.find(([a,b])=>b-a>=11000);
        if(!range)return false;
        selectManual(Math.round((range[0]+range[1])/2));
        return true;
      })()`);
      if(!available)throw Error('La última sesión requiere 11 segundos continuos de audio y video.');
      await until("cutReady?.length>=10000&&!!document.querySelector('[data-act=playEvent]')");
      await wait(700);
      decoder=null;
      await js("document.querySelector('[data-act=playEvent]').click()");
      await until("$('inlineMedia')?.currentTime>0.4");
      const quality=()=>js(`(()=>{
        const v=$('inlineMedia'),q=v.getVideoPlaybackQuality();
        return [v.currentTime,q.totalVideoFrames,q.droppedVideoFrames,dashPlayer.status().lecturas];
      })()`);
      await measure('dash',async()=>{
        const start=await quality();
        await wait(7500);
        const end=await quality();
        if(end[0]-start[0]<7)throw Error('Reproducción interrumpida.');
        return {decoder,frames:end[1]-start[1],dropped:end[2]-start[2],reads:end[3]-start[3]};
      });
      await js("$('inlineMedia').pause()");
      await wait(500);
      await measure('paused',async()=>{await wait(6500);});
      await sampleMemory('after-playback');
      await js('actions.home()');
      await wait(2000);
      await sampleMemory('closed');
      const games=await js("games.filter(g=>g.id!==game.id).slice(0,9).map(g=>g.id)");
      for(const id of games){
        await js('actions.game({id:'+JSON.stringify(id)+'})');
        await wait(850);
      }
      await wait(1800);
      await sampleMemory('before-minimize',true);
      win.minimize();
      const minimized=performance.now();
      await wait(4000);
      if(!win.isMinimized())throw Error('Se interrumpió la minimización.');
      await sampleMemory('minimized-4s',true);
      await wait(Math.max(0,120000-(performance.now()-minimized)));
      if(!win.isMinimized())throw Error('Se interrumpió la minimización.');
      await sampleMemory('minimized-120s',true);
      const start=performance.now();
      win.restore();win.show();
      await Promise.race([
        js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))'),
        wait(15000).then(()=>{throw Error('La ventana no volvió a dibujarse.');})
      ]);
      emit('restore',{twoFramesMs:Math.round(performance.now()-start)});
      await wait(2000);
      await sampleMemory('restored',true);
      cdp.detach();
    }

    wc.once('did-finish-load',()=>{
      test().then(()=>app.exit(0)).catch(error=>{
        console.error('Diagnóstico incompleto.');
        app.exit(1);
      });
    });
  });
  // Treat early window closure as an incomplete test.
  app.on('window-all-closed',()=>app.exit(1));
  require('./main.cjs');
}
