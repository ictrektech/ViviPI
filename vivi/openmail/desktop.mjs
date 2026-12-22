import {app,BrowserWindow,utilityProcess,shell,session} from 'electron'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'

let current, opening, service, worker, policy=()=>false, language='en'
const pending=new Map()
export const owns=win=>!!win && win===current
function stop() {
  const child=worker
  worker=service=null
  current?.destroy()
  child?.kill()
}
app.once('before-quit',stop)
export function applyPolicy(check) {
  policy=check
  if(check())stop()
}
export async function updateLocale(value) {
  if(!value)return
  language=value.startsWith('zh')?'zh-CN':'en'
  if(current && !current.isDestroyed()) {
    await current.webContents.executeJavaScript('window.postMessage('+JSON.stringify({type:'vivi-mail-locale',locale:language})+',location.origin)')
  }
}
async function start() {
  const cwd=join(app.getPath('userData'),'vivi-mail')
  await mkdir(cwd,{mode:0o700,recursive:true})
  if(policy())throw Error('denied')
  return new Promise((resolve,reject)=>{
    const child=utilityProcess.fork(fileURLToPath(new URL('./runtime/service.mjs',import.meta.url)),[],{
      cwd,serviceName:'Vivi Mail',stdio:'ignore',env:{...process.env,CITRUSMAIL_DESKTOP:'1',NUXT_APP_BASE_URL:'/',NODE_ENV:'production'}
    })
    worker=child
    const timer=setTimeout(()=>{child.kill();reject(Error('Mail startup timeout'))},45000)
    child.on('message',data=>{
      if(data.ready){clearTimeout(timer);resolve(data)}
      else pending.get(data.id)?.(data)
    })
    child.once('exit',()=>{
      clearTimeout(timer)
      if(worker===child){
        service=worker=null
        current?.destroy()
      }
      for(const resolve of pending.values())resolve({error:'operation_failed'})
      reject(Error('Mail service stopped'))
    })
  })
}
async function open() {
  const {origin,token}=await (service??=start().catch(e=>{service=null;throw e}))
  if(policy())throw Error('denied')
  const ses=session.fromPartition('persist:vivi-mail')
  const win=new BrowserWindow({title:'Vivi Mail',width:1180,height:810,minWidth:650,minHeight:460,
    show:false,autoHideMenuBar:true,webPreferences:{session:ses,contextIsolation:true,nodeIntegration:false,sandbox:true}})
  current=win
  win.once('closed',()=>{if(current===win)current=null})
  ses.setPermissionRequestHandler((wc,p,done)=>done(false))
  ses.webRequest.onBeforeSendHeaders({urls:[origin+'/*']},(d,done)=>{
    if(policy()||d.webContentsId!==win.webContents.id || new URL(d.url).origin!==origin)return done({cancel:true})
    done({requestHeaders:{...d.requestHeaders,'x-vivi-key':token}})
  })
  const wc=win.webContents
  wc.on('will-navigate',(event,url)=>{if(!url.startsWith(origin+'/'))event.preventDefault()})
  wc.setWindowOpenHandler(({url})=>{
    if(url.startsWith(origin+'/api/messages/'))wc.downloadURL(url)
    else if(/^https?:\/\//i.test(url)&&!url.startsWith(origin+'/'))void shell.openExternal(url)
    return {action:'deny'}
  })
  try {
    await win.loadURL(origin+'/?lang='+language)
    await updateLocale(language)
    return win
  } catch(e){win.destroy();throw e}
}
export async function show(locale) {
  if(policy())throw Error('denied')
  await updateLocale(locale)
  const win=await (opening??current??(opening=open().finally(()=>{opening=null})))
  if(win.isMinimized())win.restore()
  win.show()
  win.focus()
}
export async function request(agent,locale) {
  await show(locale)
  if(policy()||!worker)throw Error('denied')
  const id=randomUUID()
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>finish({error:'operation_failed'}),210000)
    function finish({value,error}) {
      clearTimeout(timer)
      pending.delete(id)
      if(error)reject(Error(error))
      else resolve(value)
    }
    pending.set(id,finish)
    worker.postMessage({id,input:{agent}})
  })
}
export async function importCalendar(locale,task) {
  await show(locale)
  const payload=JSON.stringify({type:'vivi-calendar',task})
  await current.webContents.executeJavaScript(`new Promise((resolve,reject)=>{
    let attempts=0
    function deliver(){
      if(window.viviMailReady){window.postMessage(${payload},location.origin);resolve()}
      else if(++attempts>150)reject(Error('Mail unavailable'))
      else setTimeout(deliver,100)
    }
    deliver()
  })`)
}
