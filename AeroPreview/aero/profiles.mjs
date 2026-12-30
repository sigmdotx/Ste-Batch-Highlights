import {readFile,lstat} from 'node:fs/promises';
import {join} from 'node:path';

async function localFile(path,limit){
  try{
    const stat=await lstat(path);
    if(stat.isFile()&&stat.size<=limit)return await readFile(path);
  }catch{/* Caché opcional. */}
}

// Read only public profile fields and keep login names private.
async function fields(path,accept){
  const data=await localFile(path,12*1024*1024);
  if(!data)return;
  const parents=[];
  let key;
  for(const match of data.toString('utf8').matchAll(/\/\/[^\r\n]*|"(?:\\.|[^"\\])*"|[{}]/g)){
    const word=match[0];
    if(word.startsWith('//'))continue;
    if(word==='{'){parents.push(key);key=undefined;continue;}
    if(word==='}'){parents.pop();key=undefined;continue;}
    const value=word.slice(1,-1).replace(/\\(["\\])/g,'$1');
    if(key===undefined)key=value.toLowerCase();
    else{
      if(key==='personaname'||key==='avatarhash')accept(parents,key,value.trim());
      key=undefined;
    }
  }
}
async function portrait(steam,id,full,hash){
  const bases=[full,id];
  if(/^[a-f0-9]{40}$/i.test(hash))bases.push(hash,hash+'_full');
  for(const base of bases)for(const ext of ['png','jpg','jpeg','webp']){
    const data=await localFile(join(steam,'config','avatarcache',base+'.'+ext),2*1024*1024);
    if(!data)continue;
    const type=data[0]===255&&data[1]===216?'jpeg':data[0]===137&&data.toString('ascii',1,4)==='PNG'?'png':
      data.toString('ascii',8,12)==='WEBP'?'webp':null;
    if(type)return {type:'image/'+type,bytes:data};
  }
  return null;
}

export async function readProfiles(steam,ids){
  const users=new Map();
  if(steam)await fields(join(steam,'config','loginusers.vdf'),(parents,k,value)=>{
    const id=parents.at(-1);
    if(!/^\d{17}$/.test(id))return;
    const short=String(BigInt(id)&0xffffffffn);
    users.set(short,{...users.get(short),full:id,[k]:value});
  });
  const profiles=[];
  for(const id of new Set(ids)){
    if(!/^\d{1,20}$/.test(id))continue;
    const login=users.get(id)||{};
    const full=login.full||String(76561197960265728n+BigInt(id));
    const local={};
    if(steam&&(!login.personaname||login.personaname===id||login.personaname===full))await fields(join(steam,'userdata',id,'config','localconfig.vdf'),(parents,k,value)=>{
      const owner=parents.at(-1);
      if(owner==='friends'||owner==='userlocalconfigstore'||([id,full].includes(owner)&&parents.at(-2)==='friends'))local[k]=value;
    });
    const name=[login.personaname,local.personaname].find(x=>x&&x!==id&&x!==full)?.slice(0,80)
      || 'Jugador '+String.fromCharCode(65+profiles.length%26)+(profiles.length>=26?Math.floor(profiles.length/26):'');
    const photo=steam?await portrait(steam,id,full,login.avatarhash||local.avatarhash):null;
    profiles.push({id,name,photo});
  }
  return profiles;
}
