import { app, BrowserWindow, dialog, ipcMain, safeStorage } from 'electron';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { botChannels, validateBotSettings } from './settings.mjs';
import { botTransports } from './bot-transports.mjs';
import { socketBots } from './socket-bots.mjs';
import { wechat, startWechatLogin, pollWechatLogin, wechatCredentials } from './wechat-bot.mjs';
import { createAgent } from './agent.mjs';
import { initialCursor, runBot } from './runner.mjs';

const bots = new Map();
const transports = { ...botTransports, ...socketBots, wechat };
const folder = join(app.getPath('userData'), 'im-bots');
const file = channel => join(folder, channel + '.bin');
const page = fileURLToPath(new URL('./index.html', import.meta.url));
const zh = app.getLocale().startsWith('zh');
let win, agent, render, confirming = false;
function persist(record) {
  mkdirSync(folder, { recursive: true, mode: 0o700 });
  const path = file(record.channel);
  writeFileSync(path + '.tmp', safeStorage.encryptString(JSON.stringify(record)), { mode: 0o600 });
  renameSync(path + '.tmp', path);
}
function start(record) {
  const { channel } = record;
  bots.get(channel)?.runner?.close();
  bots.set(channel, { record, runner: runBot(agent, transports[channel], record, persist) });
}
export function attachIM(workspace, subscribe, qr) {
  if (agent) return;
  agent = createAgent(workspace, subscribe);
  render = qr;
  for (const channel of botChannels) {
    if (!existsSync(file(channel))) continue;
    try {
      const record = JSON.parse(safeStorage.decryptString(readFileSync(file(channel))));
      if (record.channel !== channel) throw new Error();
      start(record);
    } catch { bots.set(channel, {}); }
  }
  app.once('before-quit', () => { for (const bot of bots.values()) bot.runner?.close(); });
}
async function request(command, input) {
  if (!agent) return { error: 'startup' };
  if (command === 'list') return {
    sessions: await agent.sessions(),
    channels: botChannels.map(channel => {
      const bot = bots.get(channel);
      const { sender, chat, appId } = bot?.record?.settings ?? {};
      return { channel, sender, chat, appId, session: bot?.record?.session,
        status: bot ? bot.runner?.status ?? 'locked' : 'off' };
    }),
  };
  if (command === 'qr') return startWechatLogin('desktop', render);
  if (command === 'poll') return pollWechatLogin('desktop', input.id, input.code);
  const { channel } = input;
  if (!botChannels.includes(channel) || confirming) return { error: 'invalid' };
  if (command === 'disable') {
    rmSync(file(channel), { force: true });
    bots.get(channel)?.runner?.close();
    bots.delete(channel);
    return {};
  }
  if (command !== 'enable' || !safeStorage.isEncryptionAvailable()) return { error: 'locked' };
  const settings = validateBotSettings({ ...input, enabled: true }, {}, channel,
    wechatCredentials('desktop', input.pairing));
  if (!settings) return { error: 'invalid' };
  confirming = true;
  try {
    const session = (await agent.sessions()).find(s => s.id === input.sessionId);
    if (!session) return { error: 'invalid' };
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning', buttons: zh ? ['取消','启用'] : ['Cancel','Enable'], defaultId: 0, cancelId: 0,
      message: zh ? '允许此发送者操作本机会话？聊天成员可以看到回复。' :
        'Allow this sender to control the local session? Chat members can see replies.',
      detail: [channel, settings.appId, settings.sender, settings.chat, session.project, session.title, session.id].filter(Boolean).join('\n'),
    });
    if (response !== 1) return {};
    const since = Date.now();
    const record = { channel, session, settings, since, cursor: initialCursor(channel, since), seen: [] };
    persist(record);
    start(record);
    return {};
  } finally { confirming = false; }
}
ipcMain.handle('vivi:im', async (event, command, input) => {
  if (!win || event.sender !== win.webContents || event.senderFrame !== event.sender.mainFrame ||
      event.senderFrame.url !== pathToFileURL(page).href) return { error: 'invalid' };
  try { return await request(command, input); } catch { return { error: 'failed' }; }
});
export function showIM() {
  if (win) return win.focus();
  win = new BrowserWindow({ width: 680, height: 780, autoHideMenuBar: true, webPreferences: {
    preload: fileURLToPath(new URL('./preload.cjs', import.meta.url)),
    sandbox: true, contextIsolation: true, nodeIntegration: false,
    additionalArguments: [zh ? '--vivi-language=zh' : '--vivi-language=en'],
  } });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.on('closed', () => { win = undefined; });
  void win.loadFile(page);
}
