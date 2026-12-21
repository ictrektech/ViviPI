// Scope upstream IPC, broadcasts and state to the mail window only.
import { app as host, BrowserWindow as Window } from 'electron'
import { join } from 'node:path'
export { clipboard, dialog, nativeTheme, shell, systemPreferences, safeStorage, net, session,
  Menu, Tray, nativeImage, screen, Notification, powerMonitor, globalShortcut } from 'electron'
export const directory = join(host.getPath('userData'), 'OpenMail')
let networkBlocked = () => false
export function setNetworkPolicy(check) { networkBlocked = check }
export function checkNetwork() {
  if (networkBlocked()) throw Error('Network access disabled')
}
export const handlers = new Map()
export const ipcMain = { handle(name, fn) { handlers.set(name, fn) } }
export let current: Window | null = null
export function attach(win: Window) {
  current = win
  win.once('closed', () => { if (current === win) current = null })
  for (const [name, fn] of handlers) {
    win.webContents.ipc.handle(name, (event, ...args) => {
      checkNetwork()
      if (event.senderFrame !== win.webContents.mainFrame) throw Error('Invalid mail frame')
      if (name === 'app:quitAndInstall' || name === 'app:checkForUpdates')
        throw Error('OpenMail is updated with the desktop client')
      return fn(event, ...args)
    })
  }
}
export const BrowserWindow = {
  getAllWindows: () => current ? [current] : [],
  getFocusedWindow: () => current?.isFocused() ? current : null,
  fromWebContents: wc => current?.webContents === wc ? current : null
}
export const app = new Proxy(host, {
  get(target, name) {
    if (name === 'getPath') return key => key === 'userData' ? directory : target.getPath(key)
    if (name === 'quit') return () => current?.close()
    const result = Reflect.get(target, name)
    return typeof result === 'function' ? result.bind(target) : result
  }
})
