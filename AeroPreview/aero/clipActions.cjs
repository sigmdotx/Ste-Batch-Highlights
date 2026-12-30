'use strict';

const {dirname}=require('node:path');
const {snapshot}=require('./localShare.cjs');

// Open only the destination page. Keep local paths and the LAN link private.
const destinations=new Map([
  ['youtube','https://studio.youtube.com/'],
  ['tiktok','https://www.tiktok.com/upload'],
  ['instagram','https://www.instagram.com/'],
  ['facebook','https://www.facebook.com/'],
  ['x','https://x.com/compose/post']
]);

async function clipAction({root,movie,shell,confirm},{action,ids,network}){
  if(!['reveal','trash','social'].includes(action))throw Error('Acción inválida');
  if(action==='social'&&!destinations.has(network))throw Error('Destino inválido');
  const files=await snapshot(root,movie,ids);
  if(action!=='trash'){
    const folders=new Set();
    for(const file of files){
      const dir=dirname(file.path);
      if(folders.has(dir))continue;
      folders.add(dir);
      shell.showItemInFolder(file.path);
    }
    if(action==='social')await shell.openExternal(destinations.get(network));
    return {folders:folders.size};
  }
  if(!await confirm(files.map(f=>f.name)))return {cancelled:true};
  const failed=[];
  for(const [i,id] of [...new Set(ids)].entries()){
    try{
      // Another process may replace the MP4 while the confirmation dialog is open.
      const [now]=await snapshot(root,movie,[id]);
      const old=files[i];
      if(now.path!==old.path||['dev','ino','size','mtimeMs'].some(k=>now.stat[k]!==old.stat[k]))
        throw Error('El archivo cambió');
      await shell.trashItem(now.path);
    }catch{failed.push(id);}
  }
  return {removed:files.length-failed.length,failed};
}
module.exports={clipAction};
