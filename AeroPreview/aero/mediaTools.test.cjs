'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {mkdtemp,writeFile,readdir,rm} = require('node:fs/promises');
const {join,delimiter} = require('node:path');
const {tmpdir} = require('node:os');
const {Readable} = require('node:stream');
const {checkPair,ensureTools,source} = require('./mediaTools.cjs');

async function setup(t) {
  const root=await mkdtemp(join(tmpdir(),'Ste Batch é '));
  t.after(()=>rm(root,{recursive:true,force:true}));
  return {root,path:'',signal:new AbortController().signal,ask:async()=>true,
    fetcher:async()=>{throw Error('Unexpected network request');}};
}

test('the capability check requires FFprobe, DASH, libx264 and AAC',async()=>{
  const pair={ffmpeg:'ffmpeg.exe',ffprobe:'ffprobe.exe'};
  const outputs=['ffprobe version 9.1',' D   dash   DASH',' V..... libx264 H264',' A..... aac AAC'];
  for (const omit of [-1,0,1,2,3]) {
    const execute=async(file,[flag,option],options)=>{
      assert.equal(flag,'-hide_banner');
      assert.equal(options.windowsHide,true);
      assert.equal(file,option==='-version'?pair.ffprobe:pair.ffmpeg);
      const lines={'-version':[0],'-demuxers':[1],'-encoders':[2,3]}[option];
      return {stdout:lines.filter(i=>i!==omit).map(i=>outputs[i]).join('\n')};
    };
    assert.equal(await checkPair(pair,execute),omit===-1);
  }
});

test('a compatible local PATH works offline without a prompt',async t=>{
  const options=await setup(t);
  const pair={ffmpeg:join(options.root,'ffmpeg.exe'),ffprobe:join(options.root,'ffprobe.exe')};
  for (const file of Object.values(pair)) await writeFile(file,'test');
  const actual=await ensureTools({...options,path:['.', '"'+options.root+'"'].join(delimiter),
    probe:async()=>true,ask:async()=>assert.fail('unexpected prompt')});
  assert.deepEqual(actual,pair);
});

test('declining setup leaves the library available without a download',async t=>{
  const options=await setup(t);
  let prompts=0;
  const result=await ensureTools({...options,ask:async()=>{prompts++;return false;}});
  assert.equal(result,null);
  assert.equal(prompts,1);
  assert.deepEqual(await readdir(options.root),[]);
});

for (const failure of ['offline','http','redirect','truncated','cancelled']) {
  test('setup cleans temporary files after '+failure,async t=>{
    const options=await setup(t);
    const controller=new AbortController();
    const fetcher=async(url,{signal,credentials})=>{
      assert.equal(url,source);
      assert.equal(credentials,'omit');
      assert.equal(signal,controller.signal);
      if (failure==='offline') throw Error('offline');
      if (failure==='cancelled') controller.abort();
      return {url:failure==='redirect'?'http://example.invalid':url,ok:failure!=='http',
        body:Readable.from([Buffer.from('partial')])};
    };
    const errors={offline:/offline/,http:/unavailable/,redirect:/unavailable/,truncated:/verification failed/,cancelled:/abort/i};
    await assert.rejects(ensureTools({...options,signal:controller.signal,fetcher}),errors[failure]);
    assert.deepEqual(await readdir(options.root),[]);
  });
}

const {EventEmitter}=require('node:events');
const {requestArchive,setupLocation}=require('./mediaTools.cjs');

test('test mode skips system FFmpeg without changing PATH or the regular install',()=>{
  const before=process.env.PATH;
  const app={getPath:name=>name==='temp'?tmpdir():'home'};
  const target=setupLocation(app,true);
  assert.equal(target.path,'');
  assert.equal(target.root,join(tmpdir(),'SteBatch-Test-0.4.11','bin'));
  assert.notEqual(target.root,setupLocation(app,false).root);
  assert.equal(setupLocation(app,false).path,before || '');
  assert.equal(process.env.PATH,before);
});

function fakeNet(events) {
  const request=new EventEmitter();
  request.abort=()=>request.emit('close');
  request.end=request.followRedirect=()=>queueMicrotask(()=>request.emit(...events.shift()));
  return {request:options=>{
    assert.deepEqual(options,{url:source,credentials:'omit',redirect:'manual'});
    return request;
  }};
}

const options=()=>({signal:new AbortController().signal,credentials:'omit'});
test('the final HTTPS address is tracked even with no Electron response URL',async()=>{
  const target='https://release-assets.githubusercontent.com/archive';
  const body=Object.assign(Readable.from([Buffer.from('zip')]),{statusCode:200,url:''});
  const net=fakeNet([['redirect',302,'GET',target],['response',body]]);
  const result=await requestArchive(net,source,options());
  assert.equal(result.url,target);
  assert.equal(result.body,body);
});

test('the archive request rejects HTTP redirects and redirect loops before following them',async()=>{
  const bad=fakeNet([['redirect',302,'GET','http://example.invalid']]);
  await assert.rejects(requestArchive(bad,source,options()),/Invalid redirect/);
  const loop=fakeNet(Array(6).fill(['redirect',302,'GET',source]));
  await assert.rejects(requestArchive(loop,source,options()),/Invalid redirect/);
});

test('HTTP failures report a status code without the signed URL',async()=>{
  const bad=fakeNet([['response',{statusCode:403}]]);
  await assert.rejects(requestArchive(bad,source,options()),{code:'HTTP_403'});
});

test('cancelling while waiting for a response stops the request',async()=>{
  const request=new EventEmitter();
  const controller=new AbortController();
  let stopped=false;
  request.end=()=>controller.abort();
  request.abort=()=>{stopped=true;request.emit('close');};
  await assert.rejects(requestArchive({request:()=>request},source,
    {signal:controller.signal,credentials:'omit'}),{name:'AbortError'});
  assert.equal(stopped,true);
});
