// Adapt the Steam DASH subset supported by RecordingCatalogService.
import { randomUUID } from 'node:crypto';
import { join, dirname } from 'node:path';
import { realpath, readdir, lstat, open } from 'node:fs/promises';

const changed=()=>Error('La grabación cambió. Actualiza la biblioteca y revisa el intervalo.');
const debug=process.env.STEAM_HIGHLIGHTS_DEBUG==='1';

export function describeTrack(kind,track,clip,files) {
  const {representationId:id,codec,startNumber,segmentDurationMs:step,segmentNumbers}=track??{};
  if(!/^\d{1,8}$/.test(id)||!Number.isSafeInteger(startNumber)||startNumber<0||
     !Number.isFinite(step)||step<1||!Array.isArray(segmentNumbers)||
     !/^[a-zA-Z0-9.]{1,80}$/.test(codec)||codec==='unknown')throw changed();
  const first=startNumber+Math.floor(clip.offsetInPeriodMs/step);
  const last=startNumber+Math.ceil((clip.offsetInPeriodMs+clip.durationMs)/step)-1;
  if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<startNumber||
     last<first||last-first>4096)throw changed();
  const names=new Map(),init='init-stream'+id+'.m4s';
  if(!files.includes(init))throw changed();
  const known=new Set(segmentNumbers);
  for(const file of files){
    const match=/^chunk-stream(\d+)-(\d+)\.m4s$/.exec(file);
    if(match&&match[1]===String(id)){
      const n=Number(match[2]);
      if(known.has(n))names.set(n,file);
    }
  }
  const allow=[init];
  for(let n=first;n<=last;n++){
    if(!names.has(n))throw changed();
    allow.push(names.get(n));
  }
  return {allow,info:{kind,mime:kind+'/mp4; codecs="'+codec+'"',first,last,step,
    originMs:clip.startMs-clip.offsetInPeriodMs+(first-startNumber)*step,
    width:track.width,height:track.height,bitrate:track.bandwidthBps}};
}

export function createDashReader(){
  const slots=new Map();
  async function plan(sources,clip,still=false){
    const source=sources.find(s=>s.id===clip.recordingId&&s.manifestPath===clip.manifestPath);
    if(!source||source.periodCount!==1||source.periodStartMs!==clip.startMs-clip.offsetInPeriodMs)throw changed();
    const dir=await realpath(source.videoDirectory);
    const videoRoot=await realpath(join(source.recordingRoot,'video'));
    if(dirname(dir)!==videoRoot||dir!==join(videoRoot,source.id))throw changed();
    const files=await readdir(dir);
    const tracks=(still?['video']:['video','audio']).map(k=>describeTrack(k,source[k],clip,files));
    const token=randomUUID();
    slots.set(still,{token,dir,tracks,still});
    const result={token,startMs:clip.startMs,endMs:clip.endMs,tracks:tracks.map(t=>t.info)};
    if(debug)console.info(still?'[DASH portada]':'[DASH vista previa]',result.startMs,result.endMs,result.tracks);
    return result;
  }
  function release(token){
    for(const [key,item] of slots)if(item.token===token)slots.delete(key);
  }
  async function read({token,kind,index}){
    const item=[...slots.values()].find(x=>x.token===token);
    const track=item?.tracks.find(t=>t.info.kind===kind);
    if(!track||!Number.isSafeInteger(index)||index<0||index>=track.allow.length)throw changed();
    // The renderer can request a plan index only. File paths stay in the main process.
    const path=join(item.dir,track.allow[index]);
    if(!(await lstat(path)).isFile()||await realpath(path)!==path)throw changed();
    const file=await open(path,'r');
    try{
      const meta=await file.stat();
      if(!meta.isFile()||!meta.size||meta.size>48*1024*1024)throw changed();
      if(slots.get(item.still)!==item)throw changed();
      const bytes=new Uint8Array(meta.size);
      let done=0;
      while(done<bytes.length){
        const {bytesRead}=await file.read(bytes,done,Math.min(bytes.length-done,1024*1024),done);
        if(slots.get(item.still)!==item)throw changed();
        if(!bytesRead)throw changed();
        done+=bytesRead;
      }
      return bytes.buffer;
    }finally{await file.close();}
  }
  return {plan,read,release,clear:()=>slots.clear()};
}
