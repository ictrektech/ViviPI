import test from 'node:test'
import assert from 'node:assert/strict'
import {localTurn,inboxRequest} from './im/local-turn.mjs'
import {controller} from './vivibot/controller.mjs'

const query='看一下我gmail邮箱有什么新的东西'
async function run(text, accounts, page, locale='zh-CN'){
  let record,reads=0
  const agent=Object.assign(async()=>{throw Error('unexpected model call')},{models:async()=>[]})
  const mail={connectFromBot:async()=>accounts,recentInbox:async account=>{
    assert.equal(account,'test@gmail.com');reads++;return page
  }}
  const host=localTurn(agent,async()=>mail,()=>true,locale)
  const bot=controller({host,load:()=>record,save:(_,r)=>{record=structuredClone(r)},allowed:()=>true,notify:()=>{}})
  bot.request('send',{engine:'Local',text})
  await new Promise(r=>setImmediate(r))
  const view=bot.request('view',{engine:'Local'})
  assert.equal(view.busy,false)
  assert.equal(view.error,'')
  return {reply:view.history.at(-1).text,reads}
}
const accounts=[{label:'test@gmail.com',provider:'gmail'},{label:'other@example.com',provider:'outlook'}]
test('local Gmail request reaches a matching mailbox even with all models disabled',async()=>{
  const {reads,reply}=await run(query,accounts,{offline:[],failed:[],messages:[{subject:'Test newsletter',text:'secret body',from:{name:'QA'}}]})
  assert.equal(reads,1)
  assert.match(reply,/QA · Test newsletter/)
  assert.doesNotMatch(reply,/secret body/)
})
test('setup, stale inbox, empty inbox and missing chat models are distinct',async()=>{
  assert.match((await run(query,[])).reply,/连接邮箱/)
  assert.match((await run(query,accounts,{offline:['x'],failed:[]})).reply,/刷新失败/)
  assert.match((await run('check my gmail',accounts,{offline:[],failed:[],messages:[]},'en')).reply,/Inbox is empty/)
  assert.match((await run('hello')).reply,/启用提供方/)
})
test('quoted, unrelated and compound requests never trigger the inbox shortcut',()=>{
  for(const text of ['翻译：'+query,query+'并转发','delete Gmail messages','do not check my gmail','Gmail','check my gmail\nthen reply'])assert.equal(inboxRequest(text),undefined)
})
