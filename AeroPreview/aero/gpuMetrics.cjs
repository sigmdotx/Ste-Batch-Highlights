'use strict';
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile);
const round=value=>Math.round(value*100)/100;

function cpuUsage(first,last,seconds){
  if(!Number.isFinite(seconds)||seconds<=0)throw RangeError('Duración inválida');
  const byType={};
  for(const {pid,type,cpu} of last){
    const start=first.find(p=>p.pid===pid&&p.type===type);
    if(!start)continue;
    const delta=cpu.cumulativeCPUUsage-start.cpu.cumulativeCPUUsage;
    if(Number.isFinite(delta)&&delta>=0)byType[type]=(byType[type]||0)+delta/seconds;
  }
  return {
    cpuSecondsPerSecond:Object.keys(byType).length?round(Object.values(byType).reduce((sum,n)=>sum+n,0)):null,
    byProcess:Object.fromEntries(Object.entries(byType).map(([key,value])=>[key,round(value)]))
  };
}

// These counters may describe the same physical allocation.
function allocations(rows){
  const sizes=Object.entries(rows).filter(([name])=>
    name.startsWith('skia/gpu_resources/')&&name.endsWith('/texture'));
  function bytes(node){
    const size=node?.attrs?.size;
    return size?.units==='bytes'?parseInt(size.value,16):NaN;
  }
  const mib=n=>Number.isFinite(n)?round(n/1048576):null;
  const tracked=!!rows['skia/gpu_resources']||sizes.length>0;
  return {
    skiaTextures:tracked?sizes.length:null,
    textureMiB:tracked?mib(sizes.reduce((s,[,value])=>s+bytes(value),0)):null,
    sharedImagesMiB:mib(bytes(rows['gpu/shared_images'])),
    compositorMiB:mib(bytes(rows['cc/resource_memory'])),
    transferCacheMiB:mib(bytes(rows['gpu/transfer_cache']))
  };
}

// DWM metrics for this session include other windows on the desktop.
async function windowsCounters(pid,count=4){
  if(process.platform!=='win32'||!Number.isSafeInteger(pid)||pid<=0||![1,4].includes(count))return null;
  const script=String.raw`
    $ErrorActionPreference='Stop'
    $dwm=Get-Process -Name dwm | Where-Object { $_.SessionId -eq (Get-Process -Id $PID).SessionId } | Select-Object -First 1
    if (!$dwm) { exit 1 }
    $ids=@(${pid},$dwm.Id)
    $start=$dwm.CPU
    $clock=[Diagnostics.Stopwatch]::StartNew()
    $rows=foreach ($i in 1..${count}) {
      Start-Sleep -Milliseconds 950
      $mem=Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUProcessMemory
      $engines=Get-CimInstance -ClassName Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine
      foreach($id in $ids){
        $m=@($mem | Where-Object Name -Like "pid_$($id)_*")
        $e=@($engines | Where-Object Name -Like "pid_$($id)_*engtype_3D*")
        if ($m.Count) {
          [PSCustomObject]@{
            process=if($id -eq $dwm.Id){'DWM'}else{'ElectronGPU'}
            dedicatedMiB=($m | Measure-Object -Property DedicatedUsage -Sum).Sum/1MB
            sharedMiB=($m | Measure-Object -Property SharedUsage -Sum).Sum/1MB
            busiest3DPct=if($e.Count){($e | Measure-Object -Property UtilizationPercentage -Maximum).Maximum}else{$null}
          }
        }
      }
    }
    $dwm.Refresh()
    [PSCustomObject]@{dwmCpuSecondsPerSecond=if($null -ne $start -and $null -ne $dwm.CPU){($dwm.CPU-$start)/$clock.Elapsed.TotalSeconds}else{$null}
      seconds=$clock.Elapsed.TotalSeconds
      readings=@($rows)} | ConvertTo-Json -Depth 4 -Compress`;
  try{
    const {stdout}=await run('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],
      {windowsHide:true,timeout:15000});
    return JSON.parse(stdout.trim());
  }catch{return null;}
}

module.exports={cpuUsage,allocations,windowsCounters};
