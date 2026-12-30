// Run from the repository root after npm run build.
import test from 'node:test';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
import {mkdir,mkdtemp,readFile,writeFile,rm,unlink} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import protobuf from 'protobufjs';
import {createLibrary} from './library.mjs';

const run=promisify(execFile);
const timelineId='timeline_73020261226_205833';
async function fixture(t) {
  const steam=await mkdtemp(join(tmpdir(),'Aero Steam '));
  t.after(()=>rm(steam,{force:true,recursive:true}));
  const output=join(steam,'clips');
  const root=join(steam,'userdata','101','gamerecordings');
  const other=join(steam,'userdata','202','gamerecordings');
  const raw={daterecorded:'1',starttime:'0',endtime:'5100',entries:[
    {id:'11',type:'event',time:'3600',icon:'cs2_gun_kill'},
    {id:'12',type:'event',time:'3900',icon:'cs2_knife_kill'}]};
  for (const dir of [root,other]) {
    await mkdir(join(dir,'timelines'),{recursive:true});
    await writeFile(join(dir,'timelines',timelineId+'.json'),JSON.stringify(raw));
  }
  await writeFile(join(other,'gamerecording.pb'),'');
  await writeFile(join(root,'timelines','timeline_73020261227_105904.json'),JSON.stringify({...raw,entries:[]}));
  await mkdir(join(steam,'config'));
  await writeFile(join(steam,'config','loginusers.vdf'),'"users" { "76561197960265829" { "PersonaName" "Jugador" } }');
  return {root,output,api:createLibrary(output,steam)};
}
test('Separa cuentas, ordena sesiones y conserva una timeline vacía sin índice',async t=>{
  const {api}=await fixture(t);
  const data=await api.catalog();
  assert.equal(data.games.length,1);
  assert.equal(data.profiles.length,2);
  const account=data.profiles.find(x=>x.id==='101');
  assert.equal(account.name,'Jugador');
  const [last,old]=account.library[0].history;
  assert.equal(last.stamp,'20261227105904');
  assert.equal(last.state,'missing');
  assert.deepEqual(await api.open(last.id),[]);
  const other=data.profiles.find(x=>x.id==='202').library[0].history[0];
  assert.notEqual(old.id,other.id);
  assert.equal(other.state,'damaged');
  assert.ok((await api.open(old.id)).every(e=>!e.ok));
  await assert.rejects(api.open('../'));
  await assert.rejects(api.movie('../'));
});
async function recordedSession(t){
  const {root,output,api}=await fixture(t);
  const recordingId='bg_730_20261226_205858';
  const cwd=join(root,'video',recordingId);
  await mkdir(cwd,{recursive:true});
  await run('ffmpeg',['-nostdin','-v','error','-n','-f','lavfi','-i','color=black:s=160x90:r=20',
    '-f','lavfi','-i','sine=frequency=440:sample_rate=48000','-t','5','-c:v','libx264','-g','20',
    '-sc_threshold','0','-c:a','aac','-f','dash','-use_timeline','0','-seg_duration','1','session.mpd'],{cwd});
  const mpd=join(cwd,'session.mpd');
  await writeFile(mpd,(await readFile(mpd,'utf8')).replace(/start="PT0(\.0+)?S"/,'start="PT2S"')
    .replaceAll('startNumber="1"','startNumber="3"'));
  await unlink(join(cwd,'chunk-stream0-00003.m4s'));
  const type=(await protobuf.load('src/proto/gamerecording.proto')).lookupType('CGameRecordingFile');
  const item={recordingId,startOffsetMs:2100,durationMs:3000,recordingZeroTimelineOffsetMs:100};
  await writeFile(join(root,'gamerecording.pb'),type.encode(type.create({timelines:[{timelineId,gameId:730,recordings:[item]}]})).finish());
  return {root,output,api,cwd};
}

test('Exportación individual, lote de Steam, secuencia y reintentos sin sobrescribir',async t=>{
  const {api,output,root}=await recordedSession(t);
  const account=data=>data.profiles.find(p=>p.id==='101').library[0];
  const sessionId=account(await api.catalog()).history[1].id;
  const events=await api.open(sessionId);
  assert.ok(events.every(e=>!('batchId' in e)));
  for (const e of events) {
    const [start,end] = e.bounds;
    assert.ok(start<=e.timeMs && end>e.timeMs+e.spanMs);
    const cut = api.preview({sessionId,id:e.id,beforeMs:60000,afterMs:60000});
    assert.equal(cut.start,start);
    assert.equal(cut.end,end);
  }
  const [a,b,streak]=events.map(e=>({id:e.id,sessionId,beforeMs:250,afterMs:750}));
  assert.throws(()=>api.previewMany([]));
  await assert.rejects(api.saveMany([a,a]));
  await assert.rejects(api.saveMany([a,{...b,sessionId:'otra'}]));
  await assert.rejects(api.saveMany([a,{...b,atMs:3500}]));
  await assert.rejects(api.saveMany([a,{...b,id:'12'}]));
  const single=await api.saveMany([b]);
  assert.equal(single[0].status,'exported');
  const requests=[a,{...b,afterMs:350},streak];
  const progress=[];
  const result=await api.saveMany(requests,(n,total)=>progress.push([n,total]));
  assert.deepEqual(progress,[[1,3],[2,3],[3,3]]);
  assert.deepEqual(result,requests.map(r=>({id:r.id,status:'exported',ok:true})));
  const cuts=api.previewMany(requests);
  for(const [i,id] of ['11','12'].entries()){
    const file=join(output,'101','730','101_'+timelineId+'_event_'+id+'.mp4');
    const {stdout}=await run('ffprobe',['-v','error','-show_entries','format=duration','-of','json',file]);
    const ms=Number(JSON.parse(stdout).format.duration)*1000;
    assert.ok(Math.abs(ms-cuts[i].length)<100);
  }
  const repeat=await api.saveMany([a,b]);
  assert.deepEqual(repeat.map(x=>x.status),['exists','exists']);
  const path=join(root,'timelines',timelineId+'.json');
  const raw=JSON.parse(await readFile(path,'utf8'));
  raw.entries.pop();
  await writeFile(path,JSON.stringify(raw));
  const partial=await api.saveMany([a,b]);
  assert.deepEqual(partial.map(x=>x.status),['exists','failed']);
  assert.equal(account(await api.catalog()).clips.length,4);
});

test('Vincula DASH, recorta, exporta, detecta purgas y conserva el MP4',async t=>{
  const {api,cwd,output,root}=await recordedSession(t);
  const account=data=>data.profiles.find(p=>p.id==='101').library[0];
  const session=account(await api.catalog()).history[1];
  assert.equal(session.state,'partial');
  const detail=await api.review(session.id);
  assert.deepEqual(detail.ranges,[[3100,5100]]);
  const cover=await api.frame({sessionId:session.id});
  assert.deepEqual(cover.plan.tracks.map(x=>x.kind),['video']);
  const events=await api.open(session.id);
  assert.equal(events.filter(e=>e.ok).length,4);
  const req={id:events[0].id,sessionId:session.id,beforeMs:250,afterMs:750};
  assert.deepEqual(api.preview(req),{start:3350,end:4350,length:1000,trimmed:false});
  assert.throws(()=>api.preview({...req,afterMs:-10}));
  const dash=await api.play(req);
  assert.deepEqual(dash.tracks.map(x=>x.kind),['video','audio']);
  assert.equal(dash.startMs,3250);
  assert.equal(dash.tracks[0].first,4);
  assert.equal(dash.tracks[0].last,5);
  for(const kind of ['video','audio'])for(const index of [0,1,2]){
    const data=await api.segment({token:dash.token,kind,index});
    assert.ok(data instanceof ArrayBuffer&&data.byteLength>0);
  }
  await assert.rejects(api.segment({token:dash.token,kind:'../video',index:1}));
  await assert.rejects(api.segment({token:dash.token,kind:'video',index:3}));
  api.release(dash.token);
  await assert.rejects(api.segment({token:dash.token,kind:'video',index:1}));
  const file=await api.save(req);
  assert.match(file,/\.mp4$/);
  const {stdout}=await run('ffprobe',['-v','error','-show_entries','stream=codec_name','-of','json',join(output,'101','730',file)]);
  assert.deepEqual(JSON.parse(stdout).streams.map(s=>s.codec_name),['h264','aac']);
  const path=join(root,'timelines',timelineId+'.json');
  const previous=await readFile(path,'utf8');
  await writeFile(path,JSON.stringify({...JSON.parse(previous),entries:[]}));
  const empty=await api.review(session.id);
  assert.equal(empty.events.length,0);
  assert.equal(empty.state,'partial');
  assert.equal((await api.frame({sessionId:session.id})).kind,'manual');
  const manual={sessionId:session.id,atMs:3600,beforeMs:1000,afterMs:500};
  assert.throws(()=>api.preview({...manual,atMs:3099}));
  assert.throws(()=>api.preview({...manual,atMs:5100}));
  assert.deepEqual(api.preview(manual),{start:3100,end:4100,length:1000,trimmed:true});
  const plan=await api.play(manual);
  assert.equal(plan.startMs,3000);
  assert.equal(plan.endMs,4000);
  await writeFile(path,previous);
  await api.open(session.id);
  const pending=await api.play(req);
  await unlink(join(cwd,'chunk-stream0-00004.m4s'));
  await assert.rejects(api.segment({token:pending.token,kind:'video',index:1}));
  await assert.rejects(api.save(req));
  await rm(dirname(root),{recursive:true});
  const after=account(await api.catalog());
  assert.equal(after.history.length,0);
  assert.equal(after.clips.length,1);
  assert.match(await api.movie(after.clips[0].id),/^file:/);
});

test('Admite BOM, ordena diciembre y octubre por daterecorded y señala JSON dañados sin modificarlos',async t=>{
  const {api,root}=await fixture(t);
  const dir=join(root,'timelines');
  const name='timeline_142245020261226_023828.json';
  const raw={daterecorded:'1798252708',starttime:'0',endtime:'3463800',entries:[
    {id:'1',type:'event',time:'2',icon:'death'}]};
  const content='\ufeff'+JSON.stringify(raw);
  await writeFile(join(dir,name),content);
  await writeFile(join(dir,'timeline_142245020261015_025847.json'),JSON.stringify({...raw,daterecorded:'1792033127'}));
  await writeFile(join(dir,'timeline_142245020261227_225847.json'),'{"prueba"');
  await writeFile(join(dir,'timeline_diferente.json'),'{}');
  const data=await api.catalog();
  const sessions=data.profiles.find(p=>p.id==='101').library.find(g=>g.id==='1422450').history;
  assert.deepEqual(sessions.map(s=>s.stamp),['20261226023828','20261015025847']);
  const audit=data.diagnosis.roots.find(r=>r.accountId==='101');
  assert.ok(audit.rows.find(r=>r.file===name).bom);
  assert.ok(audit.rows.some(r=>r.problem?.includes('JSON')));
  assert.ok(audit.other.includes('timeline_diferente.json'));
  assert.equal((await api.open(sessions[0].id))[0].kind,'death');
  assert.equal(await readFile(join(dir,name),'utf8'),content);
});
test('Resuelve una fecha de archivo distinta y avisa al usuario',async t=>{
  const {api,root}=await fixture(t);
  const name='timeline_142245020261015_025847.json';
  await writeFile(join(root,'timelines',name),JSON.stringify({daterecorded:'1798252708',starttime:'0',endtime:'100'}));
  const row=(await api.catalog()).diagnosis.roots.flatMap(r=>r.rows).find(r=>r.file===name);
  assert.equal(row.stamp,'20261226023828');
  assert.equal(row.differs,true);
});

test('Distingue una carpeta vacía de una grabación leída y compara raíz con userdata',async t=>{
  const {api,root}=await fixture(t);
  const path=join(root,'video','bg_1422450_20261226_023828');
  await mkdir(path,{recursive:true});
  await writeFile(join(path,'chunk-stream0-00001.m4s'),'fragmento');
  const audit=(await api.catalog()).diagnosis.roots.find(r=>r.accountId==='101');
  assert.match(audit.details[0].status,/Sin session.mpd/);
  const {compare}=await import('./ComprobarSteam.cjs');
  const userdata=dirname(dirname(root));
  const report=await compare([['Registro',dirname(userdata)],['Cliente',userdata]]);
  assert.ok(report.some(s=>s.includes('0 session.mpd · 1 fragmentos')));
  assert.ok(report.some(s=>s.includes('misma ubicación que Registro')));
  assert.ok(!report.join(' ').includes(userdata));
});
test('Detecta la muestra de diciembre aunque una raíz alternativa solo contenga octubre',async t=>{
  const {root}=await fixture(t);
  const alternative=await fixture(t);
  await writeFile(join(root,'timelines','timeline_142245020261015_025847.json'),'{}');
  await writeFile(join(alternative.root,'timelines','timeline_142245020261226_023828.json'),'{}');
  const {compare}=await import('./ComprobarSteam.cjs');
  const base=p=>dirname(dirname(p));
  const report=await compare([['Registro',base(root)],['Cliente',base(alternative.root)]]);
  assert.ok(report.some(s=>s.startsWith('Registro')&&s.includes('023828 ausente')));
  assert.ok(report.some(s=>s.startsWith('Cliente')&&s.includes('023828 presente')));
});


import {describeTrack} from './dash.mjs';

test('DASH de Steam conserva el segundo 660 y el primer número 221',()=>{
  const track={representationId:'0',codec:'hev1.2.4.L123.B0',startNumber:221,
    segmentDurationMs:3000,segmentNumbers:[221,222,223]};
  const files=['init-stream0.m4s','chunk-stream0-00221.m4s','chunk-stream0-00222.m4s','chunk-stream0-00223.m4s'];
  const clip={startMs:660432,offsetInPeriodMs:432,durationMs:5568};
  const {info,allow}=describeTrack('video',track,clip,files);
  assert.equal(info.originMs,660000);
  assert.equal(info.first,221);
  assert.equal(info.last,222);
  assert.deepEqual(allow,files.slice(0,3));
  const next=describeTrack('video',track,{startMs:663000,offsetInPeriodMs:3000,durationMs:3000},files);
  assert.deepEqual(next.allow,[files[0],files[2]]);
  assert.equal(next.info.originMs,663000);
});

test('DASH rechaza huecos, inicialización ausente y representaciones inválidas',()=>{
  const track={representationId:'1',codec:'mp4a.40.2',startNumber:1,segmentDurationMs:3000,segmentNumbers:[1,3]};
  const files=['init-stream1.m4s','chunk-stream1-1.m4s','chunk-stream1-3.m4s'];
  const clip={startMs:20,offsetInPeriodMs:20,durationMs:8000};
  assert.throws(()=>describeTrack('audio',track,clip,files));
  assert.throws(()=>describeTrack('audio',track,{...clip,durationMs:1000},files.slice(1)));
  assert.throws(()=>describeTrack('audio',{...track,representationId:'../1'},clip,files));
});

test('El alias y el avatar cambian sin duplicar la cuenta ni alterar sus sesiones',async t=>{
  const {api,root}=await fixture(t);
  const config=join(root,'../../../config');
  const before=(await api.catalog()).profiles.find(p=>p.id==='101');
  assert.equal(before.name,'Jugador');
  assert.equal(before.photo,null);
  await mkdir(join(config,'avatarcache'));
  const picture=await readFile(new URL('../ui/assets/logo.png',import.meta.url));
  await writeFile(join(config,'avatarcache','76561197960265829.png'),picture);
  await writeFile(join(config,'loginusers.vdf'),'"users" { "76561197960265829" { "PersonaName" "PlayerTwo" } }');
  const fresh=(await api.profiles()).find(p=>p.id==='101');
  assert.equal(fresh.name,'PlayerTwo');
  assert.equal(fresh.photo.type,'image/png');
  assert.deepEqual(fresh.photo.bytes,picture);
  const current=(await api.catalog()).profiles.filter(p=>p.id==='101');
  assert.equal(current.length,1);
  assert.deepEqual(current[0].library,before.library);
});
test('Si falta el perfil principal se usa la cuenta local sin mostrar el ID o el nombre de un amigo',async t=>{
  const {api,root}=await fixture(t);
  await unlink(join(root,'../../../config/loginusers.vdf'));
  const local=join(root,'../config');
  await mkdir(local);
  await writeFile(join(local,'localconfig.vdf'),
    '"UserLocalConfigStore" { "friends" { "202" { "PersonaName" "Otro" } "PersonaName" "Alex" } }');
  const {profiles}=await api.catalog();
  assert.equal(profiles.find(p=>p.id==='101').name,'Alex');
  assert.match(profiles.find(p=>p.id==='202').name,/^Jugador [A-Z]/);
});

test('Las miniaturas solo leen IDs del catálogo y conservan la portada original',async t=>{
  const {root,output}=await fixture(t);
  const steam=join(root,'../../..');
  const art=join(steam,'appcache','librarycache','730');
  const clips=join(output,'101','730');
  await mkdir(art,{recursive:true});
  await mkdir(clips,{recursive:true});
  const jpg=Buffer.from([255,216,255,1,2,3]);
  await writeFile(join(art,'library_hero.jpg'),jpg);
  const file=join(clips,'clip.mp4');
  await writeFile(file,'demo');
  const requests=[];
  const api=createLibrary(output,steam,{
    async image(kind,id,bytes){requests.push([kind,id,bytes]);return Buffer.from('card')},
    async clip(path){requests.push(path);return Buffer.from('poster')}
  });
  const data=await api.catalog();
  assert.deepEqual(data.games[0].image.bytes,jpg);
  assert.equal(await api.thumbnail(file),null);
  assert.equal(await api.card('../730'),null);
  assert.equal(requests.length,0);
  assert.equal((await api.card('730')).toString(),'card');
  assert.deepEqual(requests[0],['card','730',jpg]);
  const id=data.profiles.find(p=>p.id==='101').library[0].clips[0].id;
  assert.equal((await api.thumbnail(id)).toString(),'poster');
  assert.equal(requests[1],file);
  await unlink(file);
  await unlink(join(art,'library_hero.jpg'));
  await api.catalog();
  assert.equal(await api.card('730'),null);
  assert.equal(await api.thumbnail(id),null);
});

test('Cerrar la revisión invalida sus pistas y permite volver a abrir la sesión',async t=>{
  const {api}=await recordedSession(t);
  const data=await api.catalog();
  const sessionId=data.profiles.find(p=>p.id==='101').library[0].history[1].id;
  const {events}=await api.review(sessionId);
  const req={sessionId,id:events[0].id,beforeMs:250,afterMs:750};
  const frame=await api.frame({sessionId});
  const dash=await api.play(req);
  const read=token=>api.segment({token,kind:'video',index:0});
  api.closeReview('otra');
  assert.ok((await read(dash.token)).byteLength>0);
  api.closeReview(sessionId);
  api.closeReview(sessionId);
  await assert.rejects(read(dash.token));
  await assert.rejects(read(frame.plan.token));
  assert.throws(()=>api.preview(req));
  assert.ok((await api.frame({sessionId})).plan);
  await api.review(sessionId);
  assert.equal(api.preview(req).length,1000);
  assert.ok((await read((await api.play(req)).token)).byteLength>0);
});

test('Mantiene el icono de la lista aunque exista una carátula o un banner',async t=>{
  const {output,api}=await fixture(t);
  const dir=join(dirname(output),'appcache','librarycache','730');
  await mkdir(dir,{recursive:true});
  const thumb=Buffer.from([255,216,255,1]);
  await writeFile(join(dir,'library_600x900.jpg'),thumb);
  await writeFile(join(dir,'icon.jpg'),Buffer.from([255,216,255,2]));
  await writeFile(join(dir,'library_hero.jpg'),Buffer.from([255,216,255,3]));
  const [game]=(await api.catalog()).games;
  assert.deepEqual(game.image.bytes,thumb);
  assert.deepEqual(game.steamIcon.bytes,Buffer.from([255,216,255,2]));
});

test('Busca el icono por hash de Steam o por AppID sin recurrir al banner',async t=>{
  const {output,api}=await fixture(t);
  const cache=join(dirname(output),'appcache','librarycache');
  const dir=join(cache,'730');
  await mkdir(dir,{recursive:true});
  await writeFile(join(dir,'header.jpg'),Buffer.from([255,216,255,1]));
  const icon=Buffer.from([255,216,255,2]);
  const hashed=join(dir,'a'.repeat(40)+'.jpg');
  await writeFile(hashed,icon);
  const expected={type:'image/jpeg',bytes:icon};
  assert.deepEqual((await api.catalog()).games[0].steamIcon,expected);
  await unlink(hashed);
  assert.equal((await api.catalog()).games[0].steamIcon,null);
  await writeFile(join(cache,'730_icon.jpg'),icon);
  assert.deepEqual((await api.catalog()).games[0].steamIcon,expected);
});

test('Permite abrir otra sesión durante el lote y consultar los MP4 sin recargar Steam',async t=>{
  const {api}=await recordedSession(t);
  const [other,source]=(await api.catalog()).profiles.find(p=>p.id==='101').library[0].history;
  const events=await api.open(source.id);
  const requests=events.slice(0,2).map(e=>({sessionId:source.id,id:e.id,beforeMs:250,afterMs:500}));
  const progress=[];
  const saving=api.saveMany(requests,(done,total)=>progress.push([done,total]));
  const next=await api.review(other.id);
  assert.equal(next.events.length,0);
  const rows=await saving;
  assert.deepEqual(rows.map(r=>r.status),['exported','exported']);
  assert.deepEqual(progress,[[1,2],[2,2]]);
  const clips=await api.exportedClips(source.id);
  assert.equal(clips.length,2);
  assert.match(await api.movie(clips[0].id),/^file:/);
  assert.throws(()=>api.preview(requests[0]),/Solicitud/);
});
