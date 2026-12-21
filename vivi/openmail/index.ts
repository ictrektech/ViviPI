import { app, BrowserWindow, shell } from 'electron'
import { join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { checkNetwork, setNetworkPolicy, attach, current, directory, handlers } from './vivi-shell'
import { initDb, closeDb } from './db'
import { initSettings, setUiLanguage } from './settings-store'
import { registerIpcHandlers } from './ipc'
import { initPermissionConsent } from './permission-gate'
import { initPendingArchive } from './pending-archive'
import { startScheduler, stopScheduler } from './sync-scheduler'
import { dispatch, bindPreview, translatePreview } from './agent'

let started, opening, language, syncing = false
export function applyPolicy(check) {
  setNetworkPolicy(check)
  if (started && check()) {
    syncing = false
    stopScheduler()
    current?.destroy()
  }
}
async function start() {
  await mkdir(directory,{recursive:true,mode:0o700})
  initDb()
  await initSettings()
  initPermissionConsent(join(directory,'permission-consent.json'))
  registerIpcHandlers()
  initPendingArchive()
  app.once('will-quit', () => { stopScheduler(); closeDb() })
}
async function create() {
  const win = new BrowserWindow({
    width:1160,height:800,minWidth:680,minHeight:480,show:false,autoHideMenuBar:true,
    title:'OpenMail',titleBarStyle:'hiddenInset',
    webPreferences:{preload:join(__dirname,'../preload/index.js'),contextIsolation:true,
      nodeIntegration:false,sandbox:true,partition:'persist:vivi-openmail',additionalArguments:['--mail-lang='+language]}
  })
  attach(win)
  bindPreview(win)
  const wc = win.webContents
  wc.on('will-navigate', event => event.preventDefault())
  wc.setWindowOpenHandler(({url}) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return {action:'deny'}
  })
  try { await win.loadFile(join(__dirname,'../renderer/index.html')) }
  catch (e) { win.destroy(); throw e }
  return win
}
export const owns = win => Boolean(win && win === current)
let languageQueue = Promise.resolve()
export function updateLocale(locale?: string) {
  languageQueue = languageQueue.catch(()=>{}).then(async () => {
  if (!started) return
  await started
  const next = (locale || language || app.getLocale()).startsWith('zh') ? 'zh-CN' : 'en'
  if (language !== next) {
    await setUiLanguage(next)
    language = next
    translatePreview(current,next === "zh-CN")
    current?.webContents.send('app:preferencesChanged')
  }
  })
  return languageQueue
}
export async function show(locale?: string) {
  checkNetwork()
  await (started ??= start().catch(error => { started = null; throw error }))
  checkNetwork()
  if (!syncing) { startScheduler(); syncing = true }
  await updateLocale(locale)
  const win = await (opening ?? (current || (opening = create().finally(()=>{opening=null}))))
  checkNetwork()
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}
export async function request(input,locale) {
  await show(locale)
  return dispatch(input, current, language === 'zh-CN', handlers)
}
