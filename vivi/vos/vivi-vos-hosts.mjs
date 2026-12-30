import { lanMonitor, validRenewal, deviceRoot } from './vivi-vos-lan.mjs';
import { download, latest, newer, stageMacUpdate } from './vivi-vos-update.mjs';
import { createRequire } from 'node:module';
import { checkHttp, checkSsh, connectionOptions, sshSessions } from './vivi-vos-ports.mjs';
import { app, BrowserWindow, WebContentsView, clipboard, dialog, net, shell, ipcMain, safeStorage, session } from 'electron';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { appSkillName, startAgentSkills } from './vivi-vos-skills.mjs';
import { syncCatalog, miniProviders } from '../providers.mjs';
import { startVosAsrBridge } from './vivi-vos-asr.mjs';
import { vosAppId, vosAppStatus, vosInstallOptions, vosLifecycleRequest, vosStoreSearch, vosTaskResult } from './vivi-vos-apps.mjs';
import { certFingerprint, vosOrigin, vosAccount, sidebarSignIn, vosRequest } from './vivi-vos-client.mjs';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const projectDir = () => moduleDir;

const managerPath = () => path.join(projectDir(), 'vivi-vos-hosts.html');
const file = () => path.join(app.getPath('userData'), 'vivi-vos-hosts.json');
const instances = new Map();
const contexts = new Map();
let uiLocale = app.getLocale();
export function setLocale(locale) {
  mailLocale = locale;
  mailModule?.updateLocale(locale);
  botModule?.updateLocale(locale);
  if (uiLocale === locale) return;
  uiLocale = locale;
  if (manager && !manager.webContents.isDestroyed()) manager.webContents.send('vivi:locale', locale);
  if (miniModule) miniModule.updateLocale(locale);
}
let miniModule;
let manager;
let selectedKey;
async function pickKey() {
  const { canceled, filePaths } = await dialog.showOpenDialog(manager.owner, {
    title: uiLocale.startsWith('zh') ? '选择 SSH 私钥' : 'Select SSH private key',
    properties: ['openFile', 'showHiddenFiles'],
  });
  if (canceled || !filePaths[0]) return;
  if (/\.pub$/i.test(filePaths[0])) {
    throw new Error(uiLocale.startsWith('zh') ? '请选择私钥文件，不要选择 .pub 公钥。' : 'Choose the private key, not its .pub file.');
  }
  return filePaths[0];
}
async function approveSkill(host, id, operation) {
  const zh = uiLocale.startsWith('zh');
  const { response } = await dialog.showMessageBox({
    type: operation ? 'warning' : 'question',
    message: operation ? {
      restart: zh ? '重启此应用？正在运行的任务可能中断。' : 'Restart this app? Running tasks may stop.',
      reconcile: zh ? '修复此应用的共享目录映射？' : 'Repair the exposed paths of this app?',
      'restart-p2p': zh ? '重启此 P2P 会话？连接将暂时中断。' : 'Restart this P2P session? Connectivity will be interrupted.',
    }[operation] : zh ? '允许本机会话访问此应用的数据？' : 'Allow this local session to access app data?',
    detail: [host.name,host.origin,host.username,id].join(' · '),
    buttons: zh ? ['取消','允许一次'] : ['Cancel','Allow once'], defaultId:0,cancelId:0,
  });
  return response === 1;
}

let agentSkills;
let mailModule;
let botModule;
let mailLocale = app.getLocale();
async function loadMail() {
  const directory = path.resolve(moduleDir,'../openmail');
  mailModule ??= await import(pathToFileURL(path.join(directory, 'bridge.mjs')).href);
  mailModule.updateLocale(mailLocale);
  return mailModule;
}
export async function showOpenMail(locale, task) {
  if (typeof locale === 'string') mailLocale = locale;
  if (task) return (await loadMail()).importCalendar(mailLocale, task);
  return (await loadMail()).show(mailLocale);
}
const ssh = sshSessions(refreshSkills);
app.once('before-quit', () => ssh.close());
async function approveSsh(host, command) {
  const zh = uiLocale.startsWith('zh');
  const { sshUser, sshPort } = connectionOptions(host);
  const choice = await dialog.showMessageBox({
    type: 'warning',
    message: zh ? '允许 Agent 执行以下 SSH 命令并读取输出？' : 'Allow the agent to run this SSH command and read its output?',
    detail: [host.name, sshUser + '@' + new URL(host.origin).hostname + ':' + sshPort, command].join('\n'),
    buttons: zh ? ['取消','执行一次'] : ['Cancel','Run once'], defaultId: 0, cancelId: 0,
  });
  return choice.response === 1;
}
function refreshSkills() {
  void agentSkills?.refresh().catch(() => console.warn('Could not refresh local VOS skills'));
}
async function setupSkills() {
  const root = path.join(app.getPath('userData'), 'agent');
  const reimbursement = path.join(moduleDir,'reimbursement');
  agentSkills = await startAgentSkills({
    mail: (await loadMail()).mailBridge(),
    root, reimbursement, request:schedulerRequest, hosts: loadHosts, ssh, approveSsh,
    async call(host, route, options) {
      return client(host, route, { ...options, token: await platformToken(host) });
    },
    approve: approveSkill,
    approveRepair: approveSkill,
  });
  app.once('will-quit', () => agentSkills.close());
  refreshSkills();
}
let writes = Promise.resolve();

async function loadHosts() {
  await writes;
  try { return JSON.parse(await fs.readFile(file(), 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
}

function changeHosts(change) {
  const result = writes.then(async () => {
    let hosts = [];
    try { hosts = JSON.parse(await fs.readFile(file(), 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    const next = await change(hosts);
    const tmp = file() + '.' + randomUUID();
    try {
      await fs.writeFile(tmp, JSON.stringify(next, null, 2), { mode: 0o600, flag: 'wx' });
      await fs.rename(tmp, file());
    } finally {
      await fs.rm(tmp, { force: true });
    }
    return next;
  });
  writes = result.catch(() => {});
  return result;
}

function publicHosts(hosts) {
  return hosts.map(host => {
    const { id, name, origin, username, pin } = host;
    return { id, name, origin, username, pin, hasSavedSsh: !!host.savedSsh, sshConnected: ssh.has(id), ...connectionOptions(host) };
  });
}

// Already-open views must also recognize renewals after a legacy pin is enrolled.
const enrolledRoots = new Map();
function configureCertificates(partition, host) {
  const key = host.id + ':' + host.pin;
  if (host.tlsRoot) enrolledRoots.set(key, host.tlsRoot);
  const hostname = new URL(host.origin).hostname;
  partition.setCertificateVerifyProc(host.pin ? (request, callback) => {
    if (request.hostname !== hostname) return callback(-3);
    const certificate = request.certificate?.data;
    const root = enrolledRoots.get(key);
    callback(typeof certificate === 'string' && (root ? validRenewal(certificate, hostname, root)
      : certFingerprint(certificate) === host.pin) ? 0 : -2);
  } : null);
}

// Probe without cookies or credentials. Never accept a failed chain in this session.
async function verifyHost(host, editing, passwordEntered) {
  const probe = session.fromPartition('vivi-probe-' + randomUUID(), { cache: false });
  const hostname = new URL(host.origin).hostname;
  let observed;
  probe.setCertificateVerifyProc((request, callback) => {
    if (request.hostname !== hostname || !request.certificate?.data) return callback(-2);
    const cert = request.certificate;
    observed = {
      pin: certFingerprint(cert.data), result: request.verificationResult,
      from: cert.validStart * 1000, to: cert.validExpiry * 1000,
    };
    observed.renewed = validRenewal(cert.data, hostname, host.tlsRoot);
    callback(host.pin ? ((host.tlsRoot ? observed.renewed : observed.pin === host.pin) ? 0 : -2) : -3);
  });
  try {
    await vosRequest(probe.fetch.bind(probe), host.origin, '/ping', { expectJson: false });
    return host.pin || (host.lanDevice ? observed?.pin : undefined) || '';
  } catch (error) {
    if (!observed) throw error;
    if (host.pin) {
      if ((host.tlsRoot ? observed.renewed : observed.pin === host.pin)) throw error;
      if (!editing) throw new Error('VOS_PIN_MISMATCH');
      if (!passwordEntered) throw new Error('VOS_PIN_REENTER_PASSWORD');
    }
    if (!['net::ERR_CERT_AUTHORITY_INVALID', 'net::ERR_CERT_COMMON_NAME_INVALID'].includes(observed.result) && !(host.pin && observed.result === 'net::OK')
        || !(observed.from <= Date.now() && Date.now() < observed.to)) throw error;
  } finally {
    probe.setCertificateVerifyProc(null);
    await probe.closeAllConnections();
  }
  const zh = uiLocale.startsWith('zh');
  const fingerprint = observed.pin.toUpperCase().match(/../g).join(':');
  const choice = await dialog.showMessageBox(manager.owner, {
    type: 'warning', defaultId: 0, cancelId: 0, noLink: true,
    buttons: zh ? ['取消', '信任并连接'] : ['Cancel', 'Trust and connect'],
    message: host.pin ? (zh ? 'VOS 证书已更换，请核对新指纹' : 'VOS certificate changed. Verify the new fingerprint.') : zh ? '信任这台 VOS 主机的证书？' : 'Trust this VOS certificate?',
    detail: host.origin + '\n\nSHA-256\n' + fingerprint + '\n\n' + (zh
      ? '系统无法验证此证书。请向管理员核对指纹，确认一致后再发送登录信息。'
      : 'The system cannot verify this certificate. Check the fingerprint with your administrator before sending credentials.'),
  });
  if (choice.response !== 1) throw new Error('VOS_TRUST_CANCELLED');
  return observed.pin;
}

function hostSession(host) {
  const partition = session.fromPartition('persist:vivi-vos-' + host.id + (host.pin ? '-' + host.pin : '') + (host.sessionSuffix || ''));
  configureCertificates(partition, host);
  return partition;
}

async function loginData(host, partition) {
  if (!host.password || !safeStorage.isEncryptionAvailable()) throw new Error('Set a VOS username and password first.');
  const password = safeStorage.decryptString(Buffer.from(host.password, 'base64'));
  const response = await vosRequest(partition.fetch.bind(partition), host.origin, '/v1000/user/login', {
    json: { username: host.username, password, application: 'nas' },
  });
  return response.data;
}

async function login(host, partition) {
  const data = await loginData(host, partition);
  const token = data?.access_token;
  if (!token) throw new Error('VOS did not return an access token.');
  const expires = Number(data.expires_in);
  const lifetime = Number.isFinite(expires) && expires > 0 ? Math.min(240, expires / 2) : 120;
  return { token, until: Date.now() + lifetime * 1000 };
}

async function platformToken(host) {
  const cached = contexts.get(host.id);
  if (cached && cached.sessionSuffix === host.sessionSuffix && cached.until > Date.now()) return cached.token;
  const fresh = await login(host, hostSession(host));
  contexts.set(host.id, { ...fresh, sessionSuffix: host.sessionSuffix });
  return fresh.token;
}

function client(host, route, options) {
  const partition = hostSession(host);
  return vosRequest(partition.fetch.bind(partition), host.origin, route, options);
}

const reconnectWindow = new WeakMap();
function openRemote(host, route) {
  const key = host.id + ':' + route;
  const existing = instances.get(key);
  if (existing && !existing.isDestroyed()) { existing.focus(); return; }
  const win = new BrowserWindow({
    title: host.name,
    width: 1280, height: 840,
    webPreferences: {
      session: hostSession(host), contextIsolation: true, sandbox: true, nodeIntegration: false,
    },
  });
  instances.set(key, win);
  reconnectWindow.set(win, next => {
    const destination = new URL(route, next.origin);
    if (destination.origin !== next.origin || destination.username || destination.password) return;
    host = next;
    void win.loadURL(destination.href).catch(() => {});
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const target = new URL(url);
      if (target.origin === host.origin && !target.username && !target.password) {
        void win.loadURL(target.href);
      }
    } catch { /* ignore invalid destinations */ }
    return { action: 'deny' };
  });
  const sameOrigin = (event, url) => {
    try { if (new URL(url).origin !== host.origin) event.preventDefault(); }
    catch { event.preventDefault(); }
  };
  win.webContents.on('will-navigate', sameOrigin);
  win.webContents.on('will-redirect', sameOrigin);

  win.on('closed', () => { instances.delete(key); });
  void win.loadURL(new URL(route, host.origin).href).catch(() => {
      if (!win.isDestroyed()) void dialog.showMessageBox(win, { message: 'Could not open ' + host.name, detail: 'Check its network and TLS certificate.' });
    });
}


const sidebarViews = new Map();
const sidebarRequests = new WeakMap();
const networkAllowed = () => true;
const lan = lanMonitor({
  load: loadHosts, commit: changeHosts, allowed: networkAllowed,
  onEnroll: hostSession,
  async onMove(host) {
    contexts.delete(host.id);
    ssh?.disconnect(host.id);
    await hostSession(host).closeAllConnections();
    try { await platformToken(host); } catch { /* The next request can retry after startup. */ }
    refreshSkills();
    void refreshCatalog();
    for (const [key, win] of instances) {
      if (key.startsWith(host.id + ':') && !win.isDestroyed()) reconnectWindow.get(win)?.(host);
    }
    for (const pane of [...sidebarViews.values()]) {
      if (pane.id === host.id) pane.reopen();
    }
  },
});
let discoveryTimer;
function monitorLan() {
  if (discoveryTimer) return;
  const refresh = () => {
    void loadHosts().then(hosts => hosts.length && lan.scan()).catch(() => {});
  };
  refresh();
  discoveryTimer = setInterval(refresh, 45000);
  discoveryTimer.unref();
}
app.once('before-quit', () => clearInterval(discoveryTimer));

// Only trusted desktop IPC handlers call this. The renderer never supplies a URL or session.
export async function vosSidebar(owner, input, language, manual = false) {
  const {op, id, bounds, key} = input || {};
  const previous = sidebarViews.get(owner);
  if (op === 'close') {
    if (sidebarRequests.get(owner) === key) sidebarRequests.delete(owner);
    if (previous?.key === key) previous?.close();
    return;
  }
  if (!networkAllowed()) throw new Error('Network access is disabled');
  if (op === 'vivibot') {
    const root = path.dirname(moduleDir);
    botModule ??= await import(pathToFileURL(path.join(root, 'vivibot', 'main.mjs')).href);
    const { botTurn } = await import('../im/main.mjs');
    const { localTurn } = await import('../im/local-turn.mjs');
    return botModule.openBot(owner, language, networkAllowed, localTurn(botTurn,loadMail,networkAllowed,language||app.getLocale()), {loadMail,loadHosts,platformToken,hostSession,vosSidebar,conflict:h=>lan.conflicts.has(h.id)});
  }
  if (op === 'list') {
    monitorLan();
    return (await loadHosts()).map(host => ({
      id:host.id, name:host.username ? host.name + ' · ' + host.username : host.name, origin:host.origin, conflict:lan.conflicts.has(host.id),
    }));
  }
  if (!['show','resize'].includes(op) || typeof key !== 'string' || !key ||
      ![bounds?.x,bounds?.y,bounds?.width,bounds?.height].every(Number.isFinite)) throw new Error('Invalid panel');
  const zoom = owner.webContents.getZoomFactor();
  const size = owner.getContentBounds();
  const x = Math.max(0, Math.round(bounds.x * zoom));
  const y = Math.max(0, Math.round(bounds.y * zoom));
  const rect = {x,y,width:Math.max(0,Math.min(size.width-x,Math.round(bounds.width*zoom))),
    height:Math.max(0,Math.min(size.height-y,Math.round(bounds.height*zoom)))};
  if (op === 'resize') {
    if (previous?.key === key) { previous.bounds = bounds; previous.view.setBounds(rect); }
    return;
  }
  if (typeof id !== 'string') throw new Error('Invalid host');
  sidebarRequests.set(owner, key);
  let host, snapshot;
  do {
    snapshot = writes;
    host = id ? (await loadHosts()).find(item => item.id === id) : null;
  } while (snapshot !== writes);
  if (id && !host) throw new Error('Unknown host');
  if (owner.isDestroyed() || sidebarRequests.get(owner) !== key) return;
  sidebarViews.get(owner)?.close();

  const locale = String(language || app.getLocale());
  // A web login must never inherit cookies or storage from another account.
  const web = host && session.fromPartition('vivi-sidebar-' + randomUUID(), { cache:false });
  if (web) configureCertificates(web, host);
  const view = new WebContentsView({webPreferences:{
    contextIsolation:true, sandbox:true, nodeIntegration:false,
    ...(host ? { session:web, backgroundThrottling:false } : {
      preload:path.join(projectDir(),'vivi-vos-hosts-preload.cjs'),
      additionalArguments:[locale.startsWith('zh') ? '--vivi-language=zh' : '--vivi-language=en'],
    }),
  }});
  const wc = view.webContents;
  const parent = owner.webContents;
  const origin = host?.origin;
  const current = () => !owner.isDestroyed() && !wc.isDestroyed() &&
    sidebarRequests.get(owner) === key && sidebarViews.get(owner)?.view === view;
  function close() {
    if (sidebarViews.get(owner)?.view !== view) return;
    sidebarViews.delete(owner);
    owner.off('closed',close);
    parent.off('did-start-navigation',navigate);
    parent.off('render-process-gone',close);
    if (!owner.isDestroyed()) owner.contentView.removeChildView(view);
    if (manager?.webContents === wc) { manager = undefined; selectedKey = undefined; }
    if (!wc.isDestroyed()) wc.close();
    if (web) {
      web.setCertificateVerifyProc(null);
      void Promise.allSettled([web.closeAllConnections(), web.clearStorageData()]);
    }
  }
  function navigate(event) {
    if (event.isMainFrame && !event.isSameDocument) close();
  }
  function reopen(manualLogin = false) {
    if (!current()) return;
    const latest = sidebarViews.get(owner).bounds;
    close();
    void vosSidebar(owner, {op:'show', id, bounds:latest, key}, locale, manualLogin).catch(() => {});
  }
  async function open() {
    try {
      await wc.loadURL(origin + '/');
    } catch {
      if (current()) {
        view.setVisible(true);
        void dialog.showMessageBox(owner, {type:'warning', message:locale.startsWith('zh')
          ? '无法打开 VOS，请检查网络连接和主机证书。' : 'Cannot open VOS. Check the network and host certificate.'});
      }
      return;
    }
    if (!current()) return;
    if (!manual && host.username && host.password) {
      let timer;
      try {
        const url = new URL(wc.getURL());
        if (url.origin !== origin || url.pathname !== '/' || url.username || url.password) throw new Error();
        const data = await loginData(host, web);
        if (!current()) return;
        const signedIn = await Promise.race([
          wc.executeJavaScript(sidebarSignIn(origin, host.username, data)),
          new Promise(resolve => { timer = setTimeout(() => resolve(false), 16000); }),
        ]);
        if (!signedIn) throw new Error();
      } catch {
        // A partial sign-in might already have written tokens. Start clean
        // and never loop on invalid credentials or an unsupported web client.
        reopen(true);
        return;
      } finally {
        clearTimeout(timer);
      }
    }
    if (current()) {
      view.setVisible(true);
      wc.setBackgroundThrottling(true);
    }
  }
  sidebarViews.set(owner,{id,key,view,close,reopen,bounds});
  owner.once('closed',close);
  parent.on('did-start-navigation',navigate);
  parent.once('render-process-gone',close);
  wc.once('destroyed',close);
  wc.setWindowOpenHandler(() => ({action:'deny'}));
  const guard = (event, url) => {
    try {
      const next = new URL(url);
      if (!origin || next.origin !== origin || next.username || next.password) event.preventDefault();
    } catch { event.preventDefault(); }
  };
  wc.on('will-navigate',guard);
  wc.on('will-redirect',guard);
  if (host) view.setVisible(false);
  owner.contentView.addChildView(view);
  view.setBounds(rect);
  if (host) void open();
  else {
    manager = { webContents: wc, owner }; selectedKey = undefined;
    await wc.loadFile(managerPath());
  }
}

ipcMain.handle('vivi:vos-hosts', async (event, command, data = {}) => {
  if (!manager || event.sender !== manager.webContents || !event.senderFrame ||
      event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== pathToFileURL(managerPath()).href) {
    throw new Error('VOS host settings are available only in the desktop manager.');
  }
  const hosts = await loadHosts();
  if (command === 'pick-ssh-key') {
    const file = await pickKey();
    if (!file || manager?.webContents !== event.sender) return null;
    selectedKey = { id: randomUUID(), file };
    return { id: selectedKey.id, name: path.basename(file) };
  }
  if (command === 'discover') {
    const found = await lan.scan();
    const saved = await loadHosts();
    return found.flatMap(item => {
      const known = saved.filter(host => host.lanDevice === item.device || new URL(host.origin).hostname === item.address);
      const conflict = known.some(host => lan.conflicts.has(host.id));
      return known.length && !conflict ? [] : [{ ...item, conflict }];
    });
  }
  if (command === 'list') return publicHosts(hosts);
  if (command === 'save') {
    const origin = vosOrigin(data.origin, data.webPort);
    const name = String(data.name || new URL(origin).hostname).trim().slice(0, 100);
    const username = String(data.username ?? '').trim().slice(0, 200);
    const pin = String(data.pin ?? '').replace(/[:\s]/g, '').toLowerCase();
    if (pin && !/^[0-9a-f]{64}$/.test(pin)) throw new Error('Enter a SHA-256 certificate fingerprint.');
    const password = String(data.password ?? '');
    if (password.length > 1024 || !username) throw new Error('Enter valid VOS credentials.');
    if (password && !safeStorage.isEncryptionAvailable()) throw new Error('The operating-system credential store is unavailable.');
    let previous;
    let updated;
    let fresh;
    const next = await changeHosts(async (items) => {
      const existing = vosAccount(items, origin, username, password, data.editId);
      previous = existing;
      updated = {
        lanDevice: lan.deviceAt(origin) || (existing?.origin === origin ? existing.lanDevice : undefined),
        ...connectionOptions({ ...existing, ...data }),
        id: existing?.id || randomUUID(), name, origin, username, pin: pin || existing?.pin || '',
        password: password ? safeStorage.encryptString(password).toString('base64') : existing?.password,
      };
      if (existing?.pin && existing.pin !== updated.pin && existing.password && !password) {
        throw new Error('VOS_PIN_REENTER_PASSWORD');
      }
      if (!updated.password) throw new Error('VOS_LOGIN_REQUIRED');
      if (existing?.pin === updated.pin) updated.tlsRoot = existing?.tlsRoot;
      const verified = await verifyHost(updated, !!pin && pin === existing?.pin, !!password);
      if (verified !== updated.pin) delete updated.tlsRoot;
      updated.pin = verified;
      if (existing?.savedSsh && existing.username === username && existing.sshPort === updated.sshPort && existing.sshUser === updated.sshUser && existing.pin === updated.pin) {
        updated.savedSsh = existing.savedSsh;
      }
      const validation = session.fromPartition('vivi-validation-' + randomUUID(), { cache: false });
      configureCertificates(validation, updated);
      try {
        fresh = await login(updated, validation);
      } finally {
        await validation.closeAllConnections();
        await validation.clearStorageData();
      }
      updated.sessionSuffix = existing && (existing.pin !== updated.pin || existing.username !== username)
        ? '-' + randomUUID() : existing?.sessionSuffix;
      updated.tlsRoot ??= await deviceRoot(updated);
      return [...items.filter((item) => item.id !== updated.id), updated];
    });
    if (previous && previous.sessionSuffix !== updated.sessionSuffix) {
      for (const [key, win] of instances) if (key.startsWith(previous.id + ':')) win.destroy();
      for (const pane of [...sidebarViews.values()]) if (pane.id === previous.id) pane.reopen();
      const old = hostSession(previous);
      await old.closeAllConnections();
      await old.clearStorageData();
    }
    ssh.disconnect(updated.id);
    lan.conflicts.delete(updated.id);
    contexts.delete(updated.id);
    if (fresh) contexts.set(updated.id, { ...fresh, sessionSuffix: updated.sessionSuffix });
    hostSession(updated);
    refreshCatalog();
    refreshSkills();
    return publicHosts(next);
  }
  const host = hosts.find((item) => item.id === data.id);
  if (!host) throw new Error('VOS host was removed.');
  if (command === 'debug-ping') return checkHttp(host);
  if (command === 'check-ssh') {
    const { sshUser, sshPort } = connectionOptions(host);
    const zh = uiLocale.startsWith('zh');
    if (!sshUser) throw new Error('SSH user required');
    let password = String(data.password || '');
    let credential;
    let keyPath;
    if (data.saved) {
      if (!host.savedSsh) throw new Error('SSH credentials unavailable');
      const saved = JSON.parse(safeStorage.decryptString(Buffer.from(host.savedSsh, 'base64')));
      password = saved.password;
      keyPath = saved.keyPath;
    } else if (data.key === true) {
      if (data.keyId !== undefined) {
        if (!selectedKey || data.keyId !== selectedKey.id) {
          throw new Error(zh ? '请重新选择 SSH 私钥文件。' : 'Select the SSH private key file again.');
        }
        keyPath = selectedKey.file;
        selectedKey = undefined;
      } else {
        keyPath = await pickKey();
        if (!keyPath) return false;
      }
    }
    if (keyPath) {
      try {
        const info = await fs.stat(keyPath);
        if (!info.isFile() || info.size > 65536) throw new Error();
        credential = { privateKey: await fs.readFile(keyPath), passphrase: password || undefined };
      } catch { throw new Error('Select a readable SSH private key'); }
    } else {
      if (!password) throw new Error(zh ? '请填写 SSH 密码' : 'Enter an SSH password');
      credential = { password };
    }
    const { Client } = createRequire(app.isPackaged ? path.join(app.getAppPath(), 'package.json') : import.meta.url)('ssh2');
    let connection;
    await checkSsh(Client, host, credential, async fingerprint => {
      const choice = await dialog.showMessageBox(manager.owner, {
        type: 'warning', message: zh ? '请向管理员核对 SSH 主机指纹' : 'Verify the SSH host fingerprint with your administrator',
        detail: sshUser + '@' + new URL(host.origin).hostname + ':' + sshPort + '\n' + fingerprint,
        buttons: zh ? ['取消','核对无误并连接'] : ['Cancel','Verify and connect'], defaultId: 0, cancelId: 0,
      });
      return choice.response === 1;
    }, client => { connection = client; });
    try {
      const same = item => item.id === host.id && item.sessionSuffix === host.sessionSuffix &&
        item.sshPort === host.sshPort && item.sshUser === host.sshUser && item.pin === host.pin;
      if (data.remember === true) {
        if (!safeStorage.isEncryptionAvailable()) throw new Error('Secure storage unavailable');
        const savedSsh = safeStorage.encryptString(JSON.stringify({ password, keyPath })).toString('base64');
        await changeHosts(async items => items.map(item => same(item) ? {...item, savedSsh} : item));
      }
      if (!(await loadHosts()).some(same)) throw new Error('Host changed');
      ssh.connect(host.id, connection);
      const result = await ssh.run(host, 'getent passwd ictrek vivibit | cut -d: -f1', approveSsh);
      if (!result.error && ssh.has(host.id)) {
        const found = result.output.split(/\r?\n/).filter(name => ['ictrek','vivibit'].includes(name));
        if (found.length) await dialog.showMessageBox(manager.owner, {
          message: zh ? '检测到系统账号' : 'Detected system accounts',
          detail: found.join(', '),
        });
      }
      return true;
    } catch (error) { connection.destroy(); throw error; }
  }
  if (command === 'forget-ssh') {
    ssh.disconnect(host.id);
    return publicHosts(await changeHosts(async items => items.map(item => item.id === host.id ? {...item, savedSsh:undefined} : item)));
  }
  if (command === 'disconnect-ssh') {
    ssh.disconnect(host.id);
    return publicHosts(hosts);
  }
  if (command === 'delete') {
    for (const pane of sidebarViews.values()) if (pane.id === host.id) pane.close();
    ssh.disconnect(host.id);
    for (const [key, win] of instances) if (key.startsWith(host.id + ':')) win.close();
    contexts.delete(host.id);
    await hostSession(host).clearStorageData();
    const remaining = await changeHosts((items) => items.filter((item) => item.id !== host.id));
    refreshCatalog();
    refreshSkills();
    return publicHosts(remaining);
  }
  if (command === 'probe') {
    if (data.refreshModels === true) refreshCatalog();
    await client(host, '/ping', { expectJson: false });
    if (!host.password) return { online: true, apps: [], models: [], signedIn: false };
    const token = await platformToken(host);
    const response = await client(host, '/v1000/app/list?page_num=1&page_size=200', { token });
    const items = Array.isArray(response.data) ? response.data : response.data?.data;
    if (!Array.isArray(items)) throw new Error('Unexpected VOS app list response.');
    const apps = items.filter((item) =>
      /^[a-zA-Z0-9._-]{1,150}$/.test(item.app_id) && item.state !== 'uninstalled'
    ).map(({ app_id, name, version, state }) => ({ id: app_id, name, version, state }));
    let models = [];
    let catalogError = '';
    try {
      const response = await client(host, '/api/com.ictrek.v-scheduler/api/v1/models', { token });
      const catalog = response.models ?? response.data?.models ?? response.data;
      if (!Array.isArray(catalog)) throw new Error('Unexpected V-Scheduler catalog response.');
      models = catalog;
    } catch (error) { catalogError = error.message; }
    refreshSkills();
    return { online: true, signedIn: true, apps, models, catalogError };
  }
  if (command === 'app') {
    const id = vosAppId(data.appId);
    if (id === 'com.ictrek.openchamber' || id === 'com.ictrek.zcode') {
      return openRemote(host, '/#/app/app-drawer/' + id + '/' + id.split('.').pop());
    }
    return openRemote(host, '/app/' + encodeURIComponent(id) + '/');
  }
  if (command === 'portal') return openRemote(host, '/');
  const call = async (route, options) => client(host, route, { ...options, token: await platformToken(host) });
  if (command === 'diagnostic-prompt') {
    const id = vosAppId(data.appId);
    const skill = 'vivipi-' + appSkillName(host, id);
    const prompt = uiLocale.startsWith('zh')
      ? `请用技能 ${skill} 排查 ${host.origin} 的应用 ${id}。读取应用状态、工作流阶段和最近错误，列出依据和修复建议。不要直接执行变更。`
      : `Use skill ${skill} to diagnose ${id} on ${host.origin}. Inspect app state, workflow stage and last error. Report evidence and propose a repair without applying changes.`;
    clipboard.writeText(prompt);
    return;
  }
  if (command === 'app-status') return vosAppStatus(call, data.appId);
  if (command === 'store') return vosStoreSearch(call, data.keyword);
  if (command === 'install-options') return vosInstallOptions(call, data);
  if (command === 'lifecycle') {
    const operation = vosLifecycleRequest(data.action, data);
    if (data.action === 'install' || data.action === 'upgrade') {
      const { volume_id: _, ...selection } = operation.json;
      const reply = await call('/v1000/app-store/check_compatibility', { json: selection });
      if (reply.data?.compatible === false) throw new Error('The selected release or profile is incompatible with this VOS host.');
    }
    const localized = uiLocale.startsWith('zh');
    const actions = { restart: ['Restart', '重启'], install: ['Install', '安装'], upgrade: ['Upgrade', '升级'], uninstall: ['Uninstall', '卸载'] };
    const label = actions[data.action][localized ? 1 : 0];
    const { response } = await dialog.showMessageBox(manager.owner, {
      type: 'warning', message: localized ? `在 ${host.name} 上${label} ${data.appId}？` : `${label} ${data.appId} on ${host.name}?`,
      detail: data.action === 'uninstall'
        ? (localized ? '卸载将保留应用的持久化数据。' : 'Uninstalling keeps the app’s persistent data.')
        : data.version ? `${host.origin} · ${data.version}` : host.origin,
      buttons: [localized ? '取消' : 'Cancel', label], defaultId: 0, cancelId: 0,
    });
    if (response !== 1) return null;
    return (await call(operation.path, { json: operation.json })).data;
  }
  if (command === 'task') {
    const taskId = String(data.taskId ?? '');
    if (!/^[a-zA-Z0-9_-]{1,150}$/.test(taskId)) throw new Error('Invalid VOS task ID.');
    const response = await call('/v1000/async-task/get?task_id=' + encodeURIComponent(taskId));
    return vosTaskResult(response.data);
  }
  throw new Error('Unknown VOS hosts command.');
});

export async function showVosHosts() {
  const { settingsPane } = await import('../miniskydive/pane.mjs');
  const locale = uiLocale;
  return settingsPane(locale.startsWith('zh') ? 'VOS 主机' : 'VOS hosts', locale, {
    additionalArguments: [locale.startsWith('zh') ? '--vivi-language=zh' : '--vivi-language=en'],
    preload: path.join(projectDir(), 'vivi-vos-hosts-preload.cjs'),
  }, (wc, owner) => {
    manager = { webContents: wc, owner };
    selectedKey = undefined;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.on('will-navigate', event => event.preventDefault());
    return wc.loadFile(managerPath());
  }, wc => {
    if (manager?.webContents === wc) { manager = undefined; selectedKey = undefined; }
  });
}

async function schedulerRequest(host, route, { method = 'GET', body, headers, signal } = {}) {
      const token = await platformToken(host);
      return hostSession(host).fetch(new URL(route, host.origin).href, {
        method, body, headers: { ...headers, authorization: 'Bearer ' + token },
        redirect: 'error',
        signal: AbortSignal.any([AbortSignal.timeout(method === 'GET' ? 15_000 : 120_000), ...(signal ? [signal] : [])]),
      });
    }
let asrBridge;

export async function configureVosAsr() {
  if (asrBridge) return { origin: asrBridge.origin, key: asrBridge.key };
  await setupSkills().catch(() => console.warn('Could not initialize local VOS skills'));
  asrBridge = await startVosAsrBridge({
    hosts: loadHosts,
    request:schedulerRequest,
  });
  return { origin: asrBridge.origin, key: asrBridge.key };
}

let currentHost, controlAccounts;
export function setControlAccounts(accounts, codex) {
  controlAccounts = { listModels:id=>accounts.listModels(id), resolveAuth:id=>accounts.resolveAuth(id), codex };
}
let notifyCatalog, queue = Promise.resolve();
function refreshCatalog() {
  asrBridge?.invalidateModels();
  const host = currentHost;
  queue = queue.then(async () => {
    if (!host?.isAvailable() || host !== currentHost || !asrBridge) return;
    const response = await fetch(asrBridge.origin + '/v1/chat/providers', {
      headers: { authorization:'Bearer ' + asrBridge.key }, redirect:'error',
    });
    if (!response.ok) throw new Error('Catalog unavailable');
    const {data} = await response.json();
    if (host === currentHost) await syncCatalog(host, asrBridge, data, () => {
      if (host === currentHost) notifyCatalog?.();
    });
  }).catch(() => console.warn('ViviPI could not refresh VOS models'));
  return queue;
}
let initializing;
export async function start(host, onCatalogChanged) {
  notifyCatalog = onCatalogChanged;
  currentHost = host;
  initializing ??= configureVosAsr().catch(error => { initializing = undefined; throw error; });
  await initializing;
  await refreshCatalog();
}
export async function showMiniSkydive() {
  if (!currentHost) throw new Error('ViviPI is starting');
  await initializing;
  miniModule = await import('../miniskydive/main.mjs');
  return miniModule.showMini(asrBridge, undefined, uiLocale, async selection => { const result = await miniProviders(currentHost, controlAccounts, selection); return selection ? result.runtime : result; });
}
export async function documents() {
  if (!agentSkills) return [];
  const files = await fs.readdir(agentSkills.dir);
  return (await Promise.all(files.filter(name => /^(?:reimbursement|openmail|vivi-[a-z0-9-]+-[a-f0-9]{12})$/.test(name)).map(async slug => {
    const file = path.join(agentSkills.dir, slug, 'SKILL.md');
    const text = await fs.readFile(file,'utf8').catch(() => '');
    const meta = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(text);
    if (!meta) return;
    const id = 'vivipi-' + slug;
    const label = /^description: (.+)$/m.exec(meta[1])?.[1] || slug;
    const description = label.startsWith('"') ? JSON.parse(label) : label;
    const display = (uiLocale.startsWith('zh') ? /^display-zh: (.+)$/m : /^display-en: (.+)$/m).exec(meta[1]);
    const name = slug === 'reimbursement' ? 'reimbursement' : display ? JSON.parse(display[1]) : description;
    const date = (await fs.stat(file)).mtime.toISOString();
    return { record:{id,name,description,enabled:true,source:'imported',path:file,sizeBytes:Buffer.byteLength(text),createdAt:date,updatedAt:date},
      document:{id,name,body:text.slice(meta[0].length),location:file} };
  }))).filter(Boolean);
}

let updateTask;
export function checkUpdates(locale) {
  updateTask ??= runUpdate(locale).finally(() => { updateTask = undefined; });
  return updateTask;
}

async function runUpdate(locale) {
  const zh = locale.startsWith('zh');
  const title = zh ? '检查 ViviPI 更新' : 'Check for ViviPI updates';
  const request = net.fetch.bind(net);
  const current = app.getVersion();
  const parent = BrowserWindow.getFocusedWindow();
  const progress = value => {
    if (parent && !parent.isDestroyed()) parent.setProgressBar(value);
  };
  let folder;
  try {
    progress(2);
    const release = await latest(request, process.platform, process.arch);
    progress(-1);
    if (!newer(release.version, current)) {
      await dialog.showMessageBox({ title, message: zh ? '已是最新版本' : 'ViviPI is up to date', detail: current });
      return;
    }
    const automatic = process.platform === 'darwin';
    if (automatic && (!app.isPackaged || process.execPath.startsWith('/Volumes/') || process.execPath.includes('/AppTranslocation/'))) {
      await dialog.showMessageBox({title, message:zh ? '请从「应用程序」启动 ViviPI 后再更新。' : 'Start ViviPI from Applications before updating.'});
      return;
    }
    if (automatic && !release.zip) {
      await dialog.showMessageBox({title, message:zh ? '此版本缺少已签名的更新包，请稍后重试。' : 'The signed update archive is unavailable. Try again later.'});
      return;
    }
    const buttons = automatic
      ? (zh ? ['更新并重启','取消'] : ['Update and restart','Cancel'])
      : (zh ? ['下载','取消'] : ['Download','Cancel']);
    const { response } = await dialog.showMessageBox({
      title, message: 'ViviPI ' + current + ' → ' + release.version,
      detail: (automatic ? (zh ? '请保存工作。验证更新后将退出并重新打开应用。\n' :
        'Save your work first. The app will quit and reopen after verification.\n') : '') +
        (zh ? '从 GitHub 下载，直连失败时通过 ghfast.top、gh-proxy.com 依次重试。' :
          'Download from GitHub. If unreachable, retry via ghfast.top then gh-proxy.com.'),
      buttons, cancelId:buttons.length-1, defaultId:buttons.length-1,
    });
    if (response === buttons.length-1) return;
    if (automatic && response === 0) {
        const {autoUpdater} = await import('electron');
        folder = await fs.mkdtemp(path.join(app.getPath('temp'),'vivi-update-'));
        try {
          const archive = path.join(folder,release.zip.name);
          progress(2);
          await download(request,release.zip,archive);
          await stageMacUpdate(autoUpdater,archive,release.zip);
          progress(-1);
          await fs.rm(folder,{recursive:true,force:true}).catch(()=>{});
          folder = undefined;
          autoUpdater.quitAndInstall();
          return;
        } catch {
          progress(-1);
          await dialog.showMessageBox({
            type:'warning',title,message:zh ? '更新未完成，请稍后重试。' : 'Update incomplete. Try again later.',
            detail:zh ? '请检查网络和应用程序目录的写入权限。' : 'Check connectivity and write access to Applications.',
          });
          return;
        } finally {
          if (folder) await fs.rm(folder,{recursive:true,force:true}).catch(()=>{});
          folder = undefined;
        }
    }
    folder = await fs.mkdtemp(path.join(app.getPath('downloads'), 'ViviPI-'));
    const file = path.join(folder, release.name);
    progress(2);
    await download(request, release, file);
    progress(-1);
    folder = undefined;
    const result = await dialog.showMessageBox({
      title, message: zh ? '安装包已验证' : 'Installer verified', detail: file,
      buttons: zh ? ['打开安装包', '在文件夹中显示'] : ['Open installer', 'Show in folder'], cancelId: 1,
    });
    if (result.response !== 0 || await shell.openPath(file)) shell.showItemInFolder(file);
  } catch {
    if (folder) await fs.rm(folder, { recursive: true, force: true }).catch(() => {});
    await dialog.showMessageBox({
      type: 'error', title, message: zh ? '无法检查或下载更新' : 'Could not check or download updates',
      detail: zh ? '请检查网络及下载目录权限后重试。未通过签名或完整性验证的文件不会安装。' :
        'Check connectivity and Downloads permissions, then retry. Unverified files will not be installed.',
    });
  } finally {
    progress(-1);
  }
}
