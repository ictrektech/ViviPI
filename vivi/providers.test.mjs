import { test } from 'node:test';
import assert from 'node:assert/strict';
import { syncCatalog, miniProviders } from './providers.mjs';
import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import { inference } from './vos/inference.mjs';

test('duplicate names, offline recovery, changed port and deletion preserve unrelated accounts',async()=>{
  const direct = {id:'existing',name:'manual',protocol:'openai_compatible',baseUrl:'https://example.org/v1',enabled:true,models:[{id:'local'}]};
  const providers=[direct];
  const host={async call(method,p) {
    if (method==='providers.list') return {providers};
    if (method==='providers.create') providers.push({...p,id:randomUUID(),enabled:true});
    else if (method==='providers.update') Object.assign(providers.find(x=>x.id===p.id),p);
    else if (method==='providers.delete') providers.splice(providers.findIndex(x=>x.id===p.id),1);
    else throw Error(method);
  }};
  const bridge={origin:'http://127.0.0.1:1234',key:'test'};
  const models=[{api:'openai-chat-completions',id:'auto',vision:true}];
  const a={id:randomUUID(),name:'VOS',models},b={...a,id:randomUUID()};
  const snapshots = [];
  await syncCatalog(host,bridge,[a,b], () => snapshots.push(providers.map(p => p.enabled)));
  assert.deepEqual(snapshots, [[true, true, true]]);
  assert.equal(providers.length,3);
  assert.notEqual(providers[1].baseUrl,providers[2].baseUrl);
  const id=providers[2].id;
  await syncCatalog(host,bridge,[{...b,models:null}]);
  assert.equal(providers.length,2);
  assert.equal(providers[1].enabled,false);
  await syncCatalog(host,{...bridge,origin:'http://127.0.0.1:4321'},[b],
    () => snapshots.push(providers.map(p => p.enabled)));
  assert.deepEqual(snapshots.at(-1), [true, true]);
  assert.equal(providers[1].id,id);
  assert.equal(providers[1].enabled,true);
  assert.match(providers[1].baseUrl,/:4321/);
  assert.deepEqual(Object.keys((await miniProviders(host)).providers),['manual · existing']);
  await syncCatalog(host,bridge,[]);
  assert.deepEqual(providers,[direct]);
});

test('inference rejects unlisted endpoints, unknown targets and removal during approval', async()=>{
  const request = async (_,url) => {
    assert.ok(url.endsWith('/models'));
    return Response.json({models:[{qualified:'worker/model'}]});
  };
  for (const [endpoint, model, expected] of [['../admin','worker/model',400],['ocr','wrong',404],['embeddings','worker/model',410]]) {
    const req=Object.assign(Readable.from([Buffer.from(JSON.stringify({model}))]),{method:'POST',headers:{'content-type':'application/json','x-vivipi-endpoint':endpoint}});
    assert.equal(await inference(req,{}, {},request,()=>true,()=>false,s=>s),expected);
  }
});

test('account vision choices resolve auth only on use and stop when disabled',async()=>{
  const p={id:'a',name:'Account',enabled:true,hasOauth:true,models:[]};
  let calls=0;
  const host={call:async()=>({providers:[p]})};
  const accounts={
    listModels:async()=>[true,false].map(supportsImages=>({modelId:String(supportsImages),apiStyle:'responses',baseUrl:'https://example.org/v1',supportsImages})),
    resolveAuth:async()=>{calls++;return {apiKey:'test'}}
  };
  const {runtime}=await miniProviders(host,accounts);
  assert.equal(runtime.length,1);
  assert.equal(calls,0);
  assert.equal((await miniProviders(host,accounts,runtime[0].id)).runtime[0].token,'test');
  p.enabled=false;
  assert.deepEqual((await miniProviders(host,accounts,runtime[0].id)).runtime,[]);
  assert.equal(calls,1);
});
