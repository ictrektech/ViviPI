"""Stage the pinned OpenMail client for the host Electron ABI."""
import json, os, shutil, subprocess, sys
from pathlib import Path

here = Path(__file__).resolve().parent
source = Path(sys.argv[1]).resolve()
desktop = Path(sys.argv[2]).resolve()
root = source / 'apps/desktop'
stage = here / 'runtime'
npm = 'npm.cmd' if os.name == 'nt' else 'npm'

def run(*args):
    subprocess.run(args, cwd=root, check=True)

def patch(file, old, new):
    p = root / file
    s = p.read_text(encoding='utf8')
    if old not in s:
        raise RuntimeError(f'OpenMail contract changed: {file} {old}')
    p.write_text(s.replace(old,new),encoding='utf8')

version = subprocess.check_output(['node','-p',"require('electron/package.json').version"],cwd=desktop,text=True).strip()
if not os.environ.get('VIVI_MAIL_DEV'):
    # Upstream pins an ABI table older than all three host Electron majors.
    lock_path = root/'package-lock.json'
    lock = json.loads(lock_path.read_text(encoding='utf8'))
    abi = lock['packages']['node_modules/node-abi']
    if abi['version'] != '4.28.0':
        raise RuntimeError('Review the OpenMail Electron ABI pin')
    abi.update(version='4.45.0',
               resolved='https://registry.npmjs.org/node-abi/-/node-abi-4.45.0.tgz',
               integrity='sha512-kg6gYHoM3asqVgzjneZMQkNaTAfOqa6RY1GoRbyjRAa1isp7bonxDff3J7doGWy+zU48GqqvUT/h0YG+9QsKbw==')
    lock_path.write_text(json.dumps(lock),encoding='utf8')
    run(npm,'ci','--ignore-scripts','--no-audit','--no-fund')
for p in (root/'src/main').rglob('*.ts'):
    s = p.read_text(encoding='utf8')
    if "from 'electron'" in s:
        prefix = './' if p.parent.name == 'main' else '../'
        patch(p, "from 'electron'",f"from '{prefix}vivi-shell'")
for name in ['index.ts','vivi-shell.ts','agent.ts']:
    shutil.copy(here/name, root/'src/main'/name)
patch('src/main/permission-gate.ts', "  if (!supports('localNetwork')) return task()", '''  checkNetwork()
  const original = task
  task = () => { checkNetwork(); return original() }
  if (!supports('localNetwork')) return task()''')
with (root/'src/main/permission-gate.ts').open('a',encoding='utf8') as f:
    f.write("\nimport { checkNetwork } from './vivi-shell'\n")
patch('src/shared/providers.generated.ts', "labelKey: 'accounts.providerAliyunEnt',\n    group: 'china',\n    domains: []",
      "labelKey: 'accounts.providerAliyunEnt',\n    group: 'china',\n    domains: ['ictrek.com']")
patch('src/preload/index.ts',"import { electronAPI } from '@electron-toolkit/preload'",'')
patch('src/preload/index.ts',"contextBridge.exposeInMainWorld('electron', electronAPI)",(here/'preview.js').read_text(encoding='utf8'))
patch('src/main/ipc.ts','applyThemeSource(next.theme)','/* The host owns nativeTheme. */')
patch('src/main/ipc.ts','applyAppIcon(next.iconStyle)','/* The host owns the app icon. */')
patch('src/main/ipc.ts','await applyMenuBarSettings(next.menuBar)','/* No second tray. */')
patch('src/preload/index.ts','const api = {',"""const api = {
  hostLanguage: process.argv.find(arg => arg.startsWith('--mail-lang='))?.split('=')[1],""")
patch('src/renderer/src/lib/i18n.tsx','function initialPreference(): UiLanguage {',
      'function initialPreference(): UiLanguage {\n  if (window.api?.hostLanguage) return window.api.hostLanguage')
appearance='src/renderer/src/pages/settings/appearance.tsx'
ui=(root/appearance).read_text(encoding='utf8')
start=ui.index("""<p className="text-sm text-muted-foreground">{t('appearance.languageDescription')}</p>""")
end=ui.index('</fieldset>',start)+len('</fieldset>')
patch(appearance,ui[start:end],"""<p>{language === 'zh-CN' ? '跟随主应用语言' : 'Follows the host application'}</p>
<details className="mt-3 text-sm"><summary>{language === 'zh-CN' ? '在聊天中使用邮箱与本机 API' : 'Mail in chat and local API'}</summary>
<p>{language === 'zh-CN' ? '在聊天中说「查找今天的邮件，起草回复，先不要发送」。在邮箱中查看逐段更新的草稿。发送需核对收件人并确认。添加账户时只在邮箱窗口输入授权码。' : 'In chat, ask “Find today’s mail and draft a reply without sending.” Watch the draft update here. Review recipients and approve before sending. Enter app passwords only in Mail.'}</p>
<p>{language === 'zh-CN' ? '本机 openmail 技能通过带令牌的 POST /openmail 提交 JSON。action 为操作名，args 为按顺序排列的参数数组。用 help 列出操作，accounts:list 获取账户，draft:update 更新预览，draft:send 使用最新草稿编号。取消后不会发信，发送结果不明时先检查已发送。' : 'The local openmail skill posts JSON to POST /openmail with a bearer token. Supply action and an ordered args array. Use help to list actions, accounts:list for accounts, draft:update to preview and draft:send with the latest draft ID. Cancellation prevents sending. Check Sent before retrying an uncertain delivery.'}</p></details></div>""")
patch('src/preload/index.ts','const api = {',"""const api = {
  onAccountsChanged: (fn) => {
    const notify = () => fn()
    ipcRenderer.on('mail:accounts',notify)
    return () => ipcRenderer.removeListener('mail:accounts',notify)
  },""")
patch('src/renderer/src/components/accounts-section.tsx','  const [loadAttempt, setLoadAttempt] = useState(0)',"""  const [loadAttempt, setLoadAttempt] = useState(0)
  useEffect(() => window.api.onAccountsChanged(() => setLoadAttempt(n => n + 1)), [])""")
patch('src/renderer/src/components/app-sidebar.tsx','    window.api.accounts.list().then(setAccounts)',"""    const refresh = () => void window.api.accounts.list().then(setAccounts)
    refresh()
    return window.api.onAccountsChanged(refresh)""")
patch('src/renderer/src/pages/inbox.tsx','    window.api.accounts.list().then((list) => {',"""    const off = window.api.onAccountsChanged(() => {
      void window.api.accounts.list().then(setAccounts)
      void window.api.mailboxes.list().then(setMailboxes)
    })
    window.api.accounts.list().then((list) => {""")
patch('src/renderer/src/pages/inbox.tsx','if (isMountedRef.current) setMailboxes(list)\n    })\n  }, [])',
      'if (isMountedRef.current) setMailboxes(list)\n    })\n    return off\n  }, [])')
run(npm,'exec','--offline','--','electron-vite','build')
if not os.environ.get('VIVI_MAIL_DEV'):
    run(npm,'exec','--offline','--','electron-rebuild','-v',version,'-a',sys.argv[3],'-f','-o',
        'better-sqlite3,mac-contacts-native' if sys.platform=='darwin' else 'better-sqlite3')
    run(npm,'prune','--omit=dev','--ignore-scripts','--no-audit','--no-fund')
    if stage.exists(): shutil.rmtree(stage)
    shutil.copytree(root/'out',stage/'out')
    shutil.copytree(root/'node_modules',stage/'node_modules',ignore=shutil.ignore_patterns('.bin','.cache','obj.target','*.o','*.obj','*.pdb','*.lib','*.a'))
    shutil.copy(source/'LICENSE',stage/'LICENSE')
    (stage/'package.json').write_text(json.dumps({'type':'commonjs','private':True,'name':'openmail-runtime'}))
    assert (stage/'node_modules/better-sqlite3/build/Release/better_sqlite3.node').exists()
