'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {cpuUsage,allocations,windowsCounters}=require('./gpuMetrics.cjs');

const proc=(pid,type,seconds)=>({pid,type,cpu:{cumulativeCPUUsage:seconds}});
const bytes=value=>({attrs:{size:{units:'bytes',value}}});

test('CPU suma procesos del mismo tipo y admite más de un núcleo',()=>{
  const initial=[proc(3,'GPU',4),proc(1,'Tab',20),proc(2,'Tab',1)];
  const end=[proc(1,'Tab',21),proc(2,'Tab',3),proc(3,'GPU',6)];
  assert.deepEqual(cpuUsage(initial,end,2),{
    cpuSecondsPerSecond:2.5,byProcess:{Tab:1.5,GPU:1}
  });
});

test('CPU omite procesos nuevos y contadores reiniciados sin simular reposo',()=>{
  const initial=[proc(3,'GPU',4),proc(1,'Tab',2)];
  const end=[proc(1,'GPU',12),proc(3,'GPU',3),proc(4,'Tab',10)];
  assert.equal(cpuUsage(initial,end,2).cpuSecondsPerSecond,null);
  assert.throws(()=>cpuUsage(initial,end,0),RangeError);
});

test('Chromium usa tamaños hexadecimales y categorías que se solapan',()=>{
  const rows={
    'skia/gpu_resources':bytes('300000'),
    'skia/gpu_resources/a/texture':bytes('200000'),
    'skia/gpu_resources/b/texture':bytes('100000'),
    'skia/gpu_resources/b/buffer':bytes('80000'),
    'gpu/shared_images':bytes('500000'),
    'gpu/shared_images/x':bytes('500000'),
    'gpu/transfer_cache':bytes('300000'),
    'cc/resource_memory':bytes('180000')
  };
  assert.deepEqual(allocations(rows),{
    skiaTextures:2,textureMiB:3,sharedImagesMiB:5,compositorMiB:1.5,transferCacheMiB:3
  });
});

test('Distingue una caché vacía de una métrica no disponible',()=>{
  assert.equal(allocations({}).textureMiB,null);
  assert.equal(allocations({}).skiaTextures,null);
  assert.equal(allocations({'skia/gpu_resources':bytes('0')}).textureMiB,0);
  assert.equal(allocations({'gpu/shared_images':bytes('0')}).sharedImagesMiB,0);
  assert.equal(allocations({'gpu/shared_images':{attrs:{size:{units:'objects',value:'10'}}}}).sharedImagesMiB,null);
});

test('Rechaza PID y tamaños de muestra inválidos antes de iniciar PowerShell',async()=>{
  assert.equal(await windowsCounters(-1),null);
  assert.equal(await windowsCounters('12'),null);
  assert.equal(await windowsCounters(12,0),null);
});
