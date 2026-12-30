'use strict';
// Read-only diagnostics. Leave Steam untouched and skip JSON contents.
const {join,resolve,basename,dirname}=require('node:path');
const {realpath,readdir,stat}=require('node:fs/promises');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile);
async function entries(dir) {
  try {return await readdir(dir,{withFileTypes:true});}
  catch(e){if(e.code==='ENOENT')return []; throw e;}
}
async function compare(roots) {
  const report=[],seen=new Map();
  for(const [label,candidate] of roots) {
    if(!candidate){report.push(label+' · no detectado');continue;}
    const value=resolve(candidate);
    const path=basename(value).toLowerCase()==='userdata'?value:join(value,'userdata');
    let actual;
    try {actual=await realpath(path);}
    catch(e){report.push(label+' · userdata inaccesible ('+e.code+')');continue;}
    const key=process.platform==='win32'?actual.toLowerCase():actual;
    if(seen.has(key)){report.push(label+' · misma ubicación que '+seen.get(key));continue;}
    seen.set(key,label);
    let n=0;
    try {
      for(const account of await entries(actual)){
        if(!/^[1-9]\d*$/.test(account.name))continue;
        const root=join(actual,account.name,'gamerecordings');
        try {
          if(!(await stat(root)).isDirectory())continue;
          n++;
          const times=(await entries(join(root,'timelines'))).filter(f=>f.isFile()).map(f=>/^timeline_1422450(\d{8}_\d{6})\.json$/i.exec(f.name)?.[1]).filter(Boolean).sort();
          const dirs=(await entries(join(root,'video'))).filter(d=>d.isDirectory()&&d.name.startsWith('bg_1422450_'));
          let manifest=0,fragments=0;
          for(const d of dirs){
            for(const f of await entries(join(root,'video',d.name))){
              if(f.isFile()&&f.name==='session.mpd')manifest++;
              if(f.isFile()&&/\.m4s$/i.test(f.name))fragments++;
            }
          }
          if(!dirs.length&&!times.length) continue;
          report.push(label+' · cuenta local '+n+' · '+times.length+' JSON de Deadlock · último UTC '+(times.at(-1)||'—')+
            ' · muestra 20261226_023828 '+(times.includes('20261226_023828')?'presente':'ausente')+
            ' · '+dirs.length+' carpetas bg · '+manifest+' session.mpd · '+fragments+' fragmentos');
        }catch(e){if(e.code!=='ENOENT')report.push(label+' · error de cuenta '+e.code);}
      }
      report.push(label+' · '+n+' carpetas gamerecordings');
    }catch(e){report.push(label+' · error de lectura '+e.code);}
  }
  return report;
}

async function main(){
  const roots=[];
  if(process.platform==='win32'){
    const ps=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
    const command="$ErrorActionPreference='SilentlyContinue'; [Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); $exe=(Get-Process -Name steam | Select-Object -First 1 -ExpandProperty Path); $reg=(Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Valve\\Steam' -Name SteamPath).SteamPath; [pscustomobject]@{exe=$exe;reg=$reg} | ConvertTo-Json -Compress";
    try {
      const {stdout}=await run(ps,['-NoLogo','-NoProfile','-NonInteractive','-Command',command],{windowsHide:true,timeout:15000});
      const {exe,reg}=JSON.parse(stdout.trim());
      roots.push(['Registro',reg],['Cliente abierto',exe?dirname(exe):null]);
    }catch{console.warn('No se pudo consultar PowerShell. Puedes pasar las carpetas como argumentos.');}
  }
  for(const [i,path] of process.argv.slice(2).entries())roots.push(['Manual '+(i+1),path]);
  if(!roots.length)throw Error('Indica una carpeta de Steam o userdata.');
  console.log('\nResumen sin rutas ni identificadores de cuenta');
  for(const line of await compare(roots))console.log(line);
}
if(require.main===module)main().catch(e=>{console.error('No se pudo comprobar Steam. Indica la carpeta de Steam o userdata.');process.exitCode=1;});
module.exports={compare};
