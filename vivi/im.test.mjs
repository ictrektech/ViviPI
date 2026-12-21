import test from 'node:test';
import assert from 'node:assert/strict';
import { createIM } from './vos/im.mjs';

test('IM binds one writable chat, isolates early events and confirms before publishing', async () => {
  let listener;
  const prompts = [];
  const reply = Promise.withResolvers();
  const pending = Promise.withResolvers();
  const chat = { id:'local', title:'Example' };
  let sent = false;
  const im = createIM({
    subscribe(fn) { listener = fn; return () => { listener = null; }; },
    async confirm(_, text, outgoing) { prompts.push([text,outgoing]); return true; },
    async call(_, input) {
      if (input.op === 'bind') return { lease:'bound' };
      if (input.op === 'list') return { channels:['telegram'] };
      if (input.op === 'reply') return reply.resolve(input);
      if (input.op === 'stop') return pending.resolve({ message:null });
      if (sent) return pending.promise;
      sent = true;
      return { message:{ id:'one',text:'Hello' } };
    },
    workspace:{ async handle(req, key) {
      if (req.method === 'GET') return { items:[chat,{ id:'plan',readOnly:true }] };
      assert.equal(req.path,'/v1/sessions/local/turns');
      assert.equal(req.canApproveTools(),false);
      assert.equal(key,'one');
      req.requireActive();
      for (const [turnId,parentToolCallId,content] of [['turn',null,'answer'],['other',null,'private'],['turn','delegate','secret']]) {
        listener({ sessionId:'local',turnId,parentToolCallId,event:{ type:'message_end',message:{ role:'assistant',content } } });
      }
      listener({ sessionId:'local',turnId:'turn',event:{ type:'agent_end' } });
      return { id:'turn' };
    } },
  });
  const host = { id:'host' };
  await assert.rejects(im.handle(host,{ op:'bind',channel:'telegram',sessionId:'plan' }));
  await im.handle(host,{ op:'bind',channel:'telegram',sessionId:'local' });
  assert.equal((await reply.promise).text,'answer');
  assert.deepEqual(prompts,[['Hello',false],['answer',true]]);
  assert.equal(listener,null);
  im.stop(host);
});
