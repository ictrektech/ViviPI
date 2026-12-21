import { hasLogin, getPassword } from './accounts-store'
import { randomUUID } from 'node:crypto'
import { dialog } from 'electron'
import { detectProviderByEmail, providerEntry } from '../shared/settings'

let preview = null
let pending = null
let busy = false
const localOnly = new Set(['settings:setUiLanguage','permissions:respond','permissions:openSettings','settings:setMenuBar',
  'settings:setIconStyle','deviceSync:configure','deviceSync:test','settings:setAiApi',
  'settings:listModels','settings:testAiApi'])
function allowed(name) {
  return /^(messages|accounts|mailboxes|sync|contacts|ai|smartBoards|settings|deviceSync):/.test(name)
    && !localOnly.has(name)
}
export function bindPreview(win) {
  const wc = win.webContents
  wc.ipc.handle('mail:preview', e => {
    if (e.senderFrame === wc.mainFrame) return preview
  })
  wc.ipc.handle('mail:answer', (e, id, result) => {
    if (e.senderFrame !== wc.mainFrame || !pending || pending.id !== id || pending.wc !== wc) return
    pending.finish(result)
  })
  win.once('closed', () => {
    if (pending?.wc === wc) pending.finish(null)
  })
}
function display(win, value) {
  preview = value
  if (!win.isDestroyed()) win.webContents.send('mail:changed',value)
}
function ask(win, value) {
  return new Promise(resolve => {
    const previous = value.phase === 'credentials' ? preview : null
    const id = randomUUID()
    const timer = setTimeout(() => finish(null), 180000)
    function finish(answer) {
      clearTimeout(timer)
      pending = null
      display(win,previous)
      resolve(answer)
    }
    pending = {id,finish,wc:win.webContents}
    display(win,{...value,id})
  })
}
const address = /^[^\s<>,;@"\\]+@[^\s<>,;@"\\]+$/
function email(value) {
  if (typeof value !== 'string' || !address.test(value)) throw Error('invalid_address')
  return value
}
function recipients(list) {
  return (list ?? []).map(item => ({address:email(typeof item==='string'?item:item.address),name:null}))
}
function draft(value) {
  const {accountId='',subject='',bodyText='',inReplyToMessageId} = value
  if (typeof accountId !== 'string' || typeof subject !== 'string' || typeof bodyText !== 'string' ||
      /[\r\n]/.test(subject) || (inReplyToMessageId != null && !/^[^\s<>]+$/.test(inReplyToMessageId)))
    throw Error('invalid_draft')
  return {accountId,subject,bodyText,to:recipients(value.to),cc:recipients(value.cc),bodyHtml:null,inReplyToMessageId}
}
export async function dispatch({action,args=[]},win,zh,handlers) {
  if (busy) throw Error('busy')
  if (!Array.isArray(args) || typeof action !== 'string') throw Error('invalid_request')
  if (action === 'help') return ['accounts:prepareSend','draft:update','draft:discard','draft:send', ...[...handlers.keys()].filter(allowed)]
  const call = (key,...values) => handlers.get(key)({sender:win.webContents},...values)
  busy = true
  try {
    if (action === 'draft:discard') {
      if (!preview?.draftId || args[0] !== preview.draftId) throw Error('invalid_draft')
      display(win,null)
      return {status:'discarded'}
    }
    if (['accounts:prepareSend','draft:update','draft:send','messages:send'].includes(action)) {
      const accounts = await call('accounts:list')
      const setup = account => {
        display(win,{zh,phase:'setup',accountId:account?.id,addr:account?.email})
        return {status:'configuration_required',step:account?'repair_account':'add_account'}
      }
      if (!accounts.length) return setup()
      if (action === 'accounts:prepareSend') {
        const id = args[0]
        const selected = id ? accounts.find(a=>a.id===id) : accounts.length===1 ? accounts[0] : null
        if (id && !selected) throw Error('unknown_account')
        if (selected && !await hasLogin(selected.id)) return setup(selected)
        return {status:'choose_sender',count:accounts.length}
      }
      if (action === 'draft:send' && (!preview?.draftId || preview.draftId !== args[0] ||
          !['writing','cancelled'].includes(preview.phase))) throw Error('invalid_draft')
      const mail = draft(action === 'draft:send' ? preview.mail : args[0])
      const account = mail.accountId ? accounts.find(a=>a.id===mail.accountId) : accounts.length===1 ? accounts[0] : null
      if (mail.accountId && !account) throw Error('unknown_account')
      if (account && !await hasLogin(account.id)) return setup(account)
      const item = {zh,mail,from:account?.email,phase:'writing',draftId:randomUUID()}
      if (action === 'draft:update') {
        display(win,item)
        return {status:'preview',draftId:item.draftId}
      }
      if (!mail.to.length) throw Error('missing_recipient')
      const senders = accounts.map(({id,email,label})=>({id,email,label}))
      const selected = await ask(win,{...item,senders,phase:'review'})
      if (!selected) {
        display(win,{...item,phase:'cancelled',draftId:action === 'draft:send' ? args[0] : item.draftId})
        return {status:'cancelled'}
      }
      const sender = senders.find(a=>a.id===selected)
      const fresh = (await call('accounts:list')).find(a=>a.id===selected)
      if (!sender || !fresh || sender.email!==fresh.email) throw Error('unknown_account')
      if (!await hasLogin(selected) || !await getPassword(selected,'mailSend').catch(()=>null)) return setup(fresh)
      mail.accountId = selected
      item.from = sender.email
      display(win,{...item,phase:'sending'})
      try {
        await call('messages:send',mail)
        display(win,{...item,phase:'sent'})
        return {status:'sent',accountId:selected,from:sender.email}
      } catch (error) {
        if (error?.code==='EAUTH' || error?.responseCode===535) return setup(fresh)
        display(win,{...item,phase:'failed'})
        throw Error('send_unconfirmed')
      }
    }
    if (!handlers.has(action) || !allowed(action)) throw Error('unsupported')
    if (['accounts:add','accounts:test','accounts:updatePassword'].includes(action)) {
      const change = action === 'accounts:updatePassword'
      const input = args[0]
      const account = change ? (await call('accounts:list')).find(a=>a.id===input) : null
      const addr = email(change ? account?.email : input.email)
      const preset = change ? account : (detectProviderByEmail(addr) ?? providerEntry(input.provider))
      const imap = preset.imap ?? input.imap
      const smtp = preset.smtp ?? input.smtp
      if (![imap,smtp].every(s=>s && /^[a-z0-9.-]+$/i.test(s.host) && Number.isInteger(s.port) && ['ssl','starttls'].includes(s.encryption)))
        throw Error('encrypted_servers_required')
      const password = await ask(win,{zh,phase:'credentials',action,addr,imap,smtp})
      if (!password) return {status:'cancelled'}
      const result = change ? await call(action,input,password) :
        await call(action,{email:addr,provider:preset.value,imap,smtp,password})
      if (!win.isDestroyed() && action !== 'accounts:test') win.webContents.send('mail:accounts')
      return result ?? {status:'ok'}
    }
    const decision = await dialog.showMessageBox(win,{
      type:'question',buttons:zh?['取消','允许一次']:['Cancel','Allow once'],defaultId:0,cancelId:0,
      message:zh?'允许 Agent 执行这项邮箱操作？':'Allow this mail action once?',
      detail:action+'\n'+JSON.stringify(args,null,2)
    })
    if (decision.response !== 1 || win.isDestroyed()) return {status:'cancelled'}
    const result = await call(action,...args)
    if (action.startsWith('accounts:') && action!=='accounts:list')
      win.webContents.send('mail:accounts')
    return result ?? {status:'ok'}
  } finally { busy = false }
}

export function translatePreview(win,zh) {
  if (preview) {
    preview.zh = zh
    if (win) win.webContents.send('mail:language',zh)
  }
}
