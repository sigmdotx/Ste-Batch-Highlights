'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const vm=require('node:vm');
const {compactImages}=require('./artwork.cjs');

function fixture(){
  const blobs=new Map(), replies=[], payloads=[];
  let api,serial=0;
  const electron={
    contextBridge:{exposeInMainWorld(name,value){if(name==='steamHighlights')api=value}},
    ipcRenderer:{async invoke(channel,known){
      const result=replies.shift();
      if(channel==='library:list'){
        compactImages(result.games,'image',known.covers);
        compactImages(result.games,'steamIcon',known.icons);
        compactImages(result.profiles,'photo',known.avatars);
      }else{
        assert.equal(channel,'library:profiles');
        if(result instanceof Promise)return result;
        compactImages(result,'photo',known);
      }
      payloads.push(structuredClone(result));
      return structuredClone(result);
    }}
  };
  vm.runInNewContext(readFileSync(join(__dirname,'preload.cjs'),'utf8'),{
    require:()=>electron,process:{argv:[]},Blob,
    URL:{
      createObjectURL(blob){const url='blob:'+ ++serial;blobs.set(url,blob);return url},
      revokeObjectURL(url){assert.ok(blobs.delete(url))}
    }
  });
  return {api,replies,payloads,blobs};
}
const photo=(id,type='image/jpeg')=>({type,bytes:Buffer.from([255,216,255,id])});
const catalog=(id=1)=>({
  games:[{image:photo(id)},{image:photo(id)},{image:null}],
  profiles:[{photo:photo(id,'image/png')}]
});

test('Dos juegos con la misma portada comparten los bytes y la URL sin recodificar',async()=>{
  const {api,replies,payloads,blobs}=fixture();
  replies.push(catalog(),catalog());
  const first=await api.catalog(),next=await api.catalog();
  const url=first.games[0].image;
  assert.equal(url,first.games[1].image);
  assert.equal(first.games[2].image,null);
  assert.equal(url,next.games[0].image);
  assert.equal(blobs.size,2);
  assert.equal(blobs.get(url).type,'image/jpeg');
  assert.deepEqual(Buffer.from(await blobs.get(url).arrayBuffer()),photo(1).bytes);
  assert.ok(payloads[0].games[0].image.bytes);
  assert.equal(payloads[0].games[1].image.bytes,undefined);
  assert.equal(payloads[1].games[0].image.bytes,undefined);
  assert.equal(payloads[1].profiles[0].photo.bytes,undefined);
});

test('Los cambios de avatar y portada invalidan solo los recursos sustituidos',async()=>{
  const {api,replies,payloads,blobs}=fixture();
  replies.push(catalog(),catalog().profiles,catalog(2).profiles,catalog(2),{games:[],profiles:[]});
  const first=await api.catalog();
  await api.profiles();
  assert.equal(payloads[1][0].photo.bytes,undefined);
  const [updated]=await api.profiles();
  assert.ok(!blobs.has(first.profiles[0].photo));
  assert.ok(blobs.has(first.games[0].image));
  assert.equal(blobs.get(updated.photo).type,'image/png');
  const next=await api.catalog();
  assert.equal(next.profiles[0].photo,updated.photo);
  assert.ok(!blobs.has(first.games[0].image));
  assert.equal(blobs.size,2);
  await api.catalog();
  assert.equal(blobs.size,0);
});

test('Una consulta de perfil anterior a una recarga no revoca los avatares nuevos',async()=>{
  const {api,replies,blobs}=fixture();
  const pending=Promise.withResolvers();
  replies.push(catalog(),pending.promise,catalog(2));
  await api.catalog();
  const stale=api.profiles();
  const latest=await api.catalog();
  pending.resolve([]);
  assert.equal((await stale).length,0);
  assert.ok(blobs.has(latest.profiles[0].photo));
});

test('El icono de Steam y la portada viajan una vez y se invalidan por separado',async()=>{
  const {api,replies,payloads,blobs}=fixture();
  for(const id of [7,7,9]){
    const data=catalog();
    data.games[0].steamIcon=photo(id,'image/png');
    replies.push(data);
  }
  const [first]=(await api.catalog()).games;
  const [next]=(await api.catalog()).games;
  assert.equal(first.steamIcon,next.steamIcon);
  assert.notEqual(first.image,first.steamIcon);
  assert.equal(payloads[1].games[0].steamIcon.bytes,undefined);
  const [updated]=(await api.catalog()).games;
  assert.equal(first.image,updated.image);
  assert.ok(!blobs.has(first.steamIcon));
  assert.equal(blobs.get(updated.steamIcon).type,'image/png');
});
