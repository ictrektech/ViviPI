import test from 'node:test';
import assert from 'node:assert/strict';
import { skillTitle, appSkillName } from './vos/vivi-vos-skills.mjs';
import { createAgent } from './im/agent.mjs';

test('VOS app labels contain only the app and host while commands keep their identity', () => {
  const a = {name:'35',username:'user',id:'a',origin:'https://a.test'};
  const b = {name:'192',username:'user',id:'b',origin:'https://b.test'};
  const row = {app_id:'com.ictrek.gitea'};
  assert.equal(skillTitle(a,row,[a,b],true),'Gitea · 35');
  assert.equal(skillTitle(b,row,[a,b],false),'Gitea · 192');
  assert.notEqual(appSkillName(a,row.app_id),appSkillName(b,row.app_id));
  assert.equal(skillTitle(a,{app_id:'com.ictrek.custom',name:{'zh-CN':'图片处理',en:'Images'}},[a,b],true),'图片处理 · 35');
  assert.equal(skillTitle(a,row,[a,{...b,name:'35',username:'other'}],true),'Gitea · 35 (user)');
});
test('new IM sessions use the local workspace without enabling LAN or approving tools',async()=>{
  const agent = createAgent({handle(req){
    assert.equal(req.path,'/v1/sessions');
    assert.equal(req.method,'POST');
    assert.equal(req.canApproveTools(),false);
    assert.equal(req.body.projectId,null);
    return {id:'local'};
  }});
  assert.equal((await agent.create()).id,'local');
});
