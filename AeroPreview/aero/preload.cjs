'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('highlightAppearance',{
  setMaterial:value=>ipcRenderer.invoke('appearance:set',value),
  sample:()=>ipcRenderer.invoke('appearance:sample')
});

function subscribe(channel,callback){
  const listener=(_event,...args)=>callback(...args);
  ipcRenderer.on(channel,listener);
  return ()=>ipcRenderer.removeListener(channel,listener);
}
// Keep URLs in preload to avoid copying image bytes through contextBridge again.
function imagePool(field){
  let urls=new Map();
  function replace(rows){
    const next=new Map();
    for(const row of rows){
      const image=row[field];
      if(!image)continue;
      const {key,bytes,type}=image;
      let url=next.get(key)||urls.get(key);
      if(!url&&bytes?.byteLength)url=URL.createObjectURL(new Blob([bytes],{type}));
      if(url)next.set(key,url);
      row[field]=url||null;
    }
    for(const [key,url] of urls)if(!next.has(key))URL.revokeObjectURL(url);
    urls=next;
    return rows;
  }
  return {keys:()=>[...urls.keys()],replace};
}
const icons=imagePool('steamIcon'),covers=imagePool('image'),avatars=imagePool('photo');
let generation=0;
async function catalog(){
  const request=++generation;
  const data=await ipcRenderer.invoke('library:list',{icons:icons.keys(),covers:covers.keys(),avatars:avatars.keys()});
  if(request!==generation)throw Error('El catálogo cambió durante la lectura.');
  icons.replace(data.games);
  covers.replace(data.games);
  avatars.replace(data.profiles);
  return data;
}
async function profiles(){
  const request=generation;
  const rows=await ipcRenderer.invoke('library:profiles',avatars.keys());
  // A stale response must never revoke avatars from a newer catalog.
  return request===generation?avatars.replace(rows):[];
}

const coverMode = process.argv.includes('--sh-cover=steam') ? 'steam' :
  process.argv.includes('--sh-cover=fixed') ? 'fixed' : 'dynamic';
contextBridge.exposeInMainWorld('steamHighlights',{
  coverMode,
  clipAction:request=>ipcRenderer.invoke('clips:action',request),
  shareNetworks:()=>ipcRenderer.invoke('share:networks'),
  shareStart:request=>ipcRenderer.invoke('share:start',request),
  shareStatus:()=>ipcRenderer.invoke('share:status'),
  shareDecide:choice=>ipcRenderer.invoke('share:decide',choice),
  shareStop:()=>ipcRenderer.invoke('share:stop'),
  catalog,
  review:id=>ipcRenderer.invoke('library:review',id),
  closeReview:id=>ipcRenderer.invoke('library:closeReview',id),
  frame:query=>ipcRenderer.invoke('library:frame',query),
  automatic:()=>ipcRenderer.invoke('library:automatic'),
  play:request=>ipcRenderer.invoke('library:play',request),
  metrics:()=>ipcRenderer.invoke('library:metrics'),
  segment:query=>ipcRenderer.invoke('library:segment',query),
  release:token=>ipcRenderer.invoke('library:release',token),
  open:id=>ipcRenderer.invoke('library:open',id),
  preview:request=>ipcRenderer.invoke('library:preview',request),
  previewMany:requests=>ipcRenderer.invoke('library:previewMany',requests),
  save:requests=>ipcRenderer.invoke('library:save',requests),
  card:id=>ipcRenderer.invoke('library:card',id),
  thumbnail:id=>ipcRenderer.invoke('library:thumbnail',id),
  movie:id=>ipcRenderer.invoke('library:movie',id),
  profiles,
  minimize:()=>ipcRenderer.invoke('windows:minimize'),
  toggleSize:()=>ipcRenderer.invoke('windows:toggle'),
  onSize:callback=>subscribe('windows:state',callback),
  onTrim:callback=>subscribe('windows:trim',()=>{
    if(document.hidden&&callback())require('electron').webFrame.clearCache();
  }),
  customBar:process.platform==='win32',
  windows:()=>ipcRenderer.invoke('windows:get'),
  login:enabled=>ipcRenderer.invoke('windows:login',enabled),
  monitor:enabled=>ipcRenderer.invoke('windows:monitor',enabled),
  close:()=>ipcRenderer.invoke('windows:close'),
  onGame:callback=>subscribe('game:started',callback),
  onBusy:callback=>subscribe('game:busy',callback),
  onProgress:callback=>subscribe('export:progress',callback)
});
