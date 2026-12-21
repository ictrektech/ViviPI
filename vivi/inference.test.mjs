import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { inference } from './vos/inference.mjs';

test('query routing, Auto capability selection and credential filtering', async t => {
  const calls = [];
  const upstream = async (_,path,options) => {
    if (!options) return Response.json({ models:[{ qualified:'a/b' },{ id:'auto' }] });
    calls.push({ path,...options });
    return new Response('done',{ headers:{ 'x-vscheduler-auto-model':'a/b','set-cookie':'hidden' } });
  };
  const server = createServer((req,res) => inference(req,res,{},upstream,()=>true,()=>true,
    code => { res.writeHead(code); res.end(); }));
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const invoke = (endpoint,options={}) => fetch('http://127.0.0.1:'+server.address().port,{
    ...options, headers:{ 'x-vivipi-endpoint':endpoint,'x-vivipi-model':'a%2Fb',...options.headers },
  });
  for (const route of ['audio/voices','audio/speakers','ml/video/structure/tasks/abc-12']) {
    const response = await invoke(route);
    assert.equal(response.status,200);
    assert.equal(calls.at(-1).path,'/api/com.ictrek.v-scheduler/v1/'+route+'?model=a%2Fb');
    assert.equal(calls.at(-1).body,undefined);
  }
  assert.equal((await invoke('ml/video/structure/tasks/../admin')).status,400);
  const options = { method:'POST', body:'{"model":"auto"}',headers:{ 'content-type':'application/json','authorization':'fake' } };
  assert.equal((await invoke('ml/predictions',options)).status,400);
  options.headers['x-vscheduler-auto-capability']='ocr';
  options.headers['x-vscheduler-auto-local-only']='true';
  const reply = await invoke('ml/predictions',options);
  assert.equal(reply.headers.get('x-vscheduler-auto-model'),'a/b');
  assert.equal(reply.headers.get('set-cookie'),null);
  assert.equal(calls.at(-1).headers.authorization,undefined);
  assert.equal(calls.at(-1).headers['x-vscheduler-auto-local-only'],'true');
});
