import test from 'node:test';
import assert from 'node:assert/strict';
import { createAgent } from './im/agent.mjs';
import { runBot } from './im/runner.mjs';
import { botTransports } from './im/bot-transports.mjs';
import { validateBotSettings } from './im/settings.mjs';
import { socketBots } from './im/socket-bots.mjs';
import { wechat } from './im/wechat-bot.mjs';

test('local turn only returns matching root answer including events before start acknowledgement', async () => {
  let listener;
  const agent = createAgent({ async handle(req) {
    if (req.method === 'GET') return { items:[{id:'private',readOnly:true},{id:'local'}] };
    assert.equal(req.path, '/v1/sessions/local/turns');
    assert.equal(req.canApproveTools(),false);
    const emit = (text, options) => listener({ sessionId:'local', turnId:'mine',
      event:{ type:'message_end', message:{role:'assistant',content:text} },...options });
    emit('ok');
    emit('other',{turnId:'other'});
    emit('child',{parentToolCallId:'child'});
    emit('different',{sessionId:'different'});
    listener({sessionId:'local',turnId:'mine',event:{type:'agent_end'}});
    return {id:'mine'};
  } }, fn => { listener=fn; return () => { listener=null; }; });
  const sessions = await agent.sessions();
  assert.equal(sessions.length,1);
  assert.equal(await agent.turn({session:sessions[0]},{text:'hi'},new AbortController().signal),'ok');
  assert.equal(listener,null);
});

test('Telegram sends only fresh authorized private text to the selected desktop session once', {timeout:3000}, async t => {
  const done = Promise.withResolvers();
  const calls = [];
  const now = Math.floor(Date.now()/1000);
  const update = (id, user, date=now, type='private') => ({update_id:id,message:{date,chat:{id:user,type},from:{id:user},text:'/pi hello'}});
  t.mock.method(globalThis,'fetch',async (url,opts) => {
    if (url.endsWith('/getUpdates')) return Response.json({result:[update(1,5,now-50),update(2,6),update(3,5,now,'group'),update(4,5),update(4,5)]});
    done.resolve(JSON.parse(opts.body));
    return Response.json({result:true});
  });
  const record = {channel:'telegram',session:{id:'local'},settings:{sender:'5'},since:now*1000,seen:[]};
  const runner = runBot({ async turn(b,m) { calls.push([b.session.id,m.text]);return 'answer'; } },
    botTransports.telegram,record,r => calls.push(r.cursor));
  t.after(() => runner.close());
  assert.deepEqual(await done.promise,{chat_id:5,text:'answer'});
  assert.deepEqual(calls,[5,['local','hello']]);
});

test('stop is scoped to a bot turn, disable suppresses late delivery', async () => {
  let req;
  const agent = createAgent({ handle(r) {req=r;return {stopped:true};} });
  const binding = {session:{id:'local'}};
  assert.equal(await agent.stop(binding),false);
  assert.equal(req,undefined);
  binding.turnId='abc';
  assert.equal(await agent.stop(binding),true);
  assert.equal(req.path,'/v1/turns/abc:interrupt');
  assert.deepEqual(req.body,{sessionId:'local'});
  const started = Promise.withResolvers(), answer = Promise.withResolvers();
  let sent = false;
  const runner = runBot({turn(){started.resolve();return answer.promise;}},{
    read:async()=>[{cursor:'1',sender:'owner',chat:'private',text:'go'}],send(){sent=true;}
  },{channel:'discord',session:binding.session,settings:{sender:'owner'},seen:[]},()=>{});
  await started.promise;
  runner.close();
  answer.resolve('late');
  await runner.done;
  assert.equal(sent,false);
});
test('all transports ship locally and invalid credentials fail closed', () => {
  assert.equal(Object.keys({...socketBots,...botTransports,wechat}).length,9);
  assert.equal(validateBotSettings({enabled:true,token:'',sender:'unauthorized'},{}),undefined);
});

test('live text accumulates only matching root deltas before completion', async () => {
  let listener;
  const updates=[];
  const agent=createAgent({async handle(){
    const emit=(turnId,event)=>listener({sessionId:'s',turnId,event});
    const delta=deltaText=>({type:'message_update',stream:'delta',message:{role:'assistant',id:'m',content:''},deltaText});
    emit('other',delta('foreign'));
    emit('turn',delta('first'));
    emit('turn',delta(' second'));
    emit('turn',{type:'message_end',message:{role:'assistant',content:'first second!'}});
    emit('turn',{type:'agent_end'});
    return {id:'turn'};
  }},fn=>{listener=fn;return ()=>{listener=null}});
  const reply=await agent.turn({session:{id:'s'}},{text:'hi'},new AbortController().signal,v=>updates.push(v));
  assert.deepEqual(updates,['first','first second']);
  assert.equal(reply,'first second!');
  assert.equal(listener,null);
});
