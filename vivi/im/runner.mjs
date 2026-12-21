import { setTimeout as wait } from 'node:timers/promises';

export function initialCursor(channel, now) {
  if (channel === 'slack') return String(now / 1000);
  if (channel === 'discord') return String(BigInt(now - 1420070400000) << 22n);
  if (['feishu','lark'].includes(channel)) return { time: String(now), ids: [] };
}

// Checkpoint before dispatch. Never replay a desktop action after a restart.
export function runBot(agent, transport, record, persist) {
  const { settings, channel, session } = record;
  const controller = new AbortController();
  const { signal } = controller;
  const binding = { session, status: 'starting', busy: false };
  binding.close = () => { controller.abort(); transport.close?.(); };
  async function reply(chat, text) {
    const chars = Array.from(text);
    for (let i = 0; i < chars.length; i += 900) {
      signal.throwIfAborted();
      await transport.send(settings, chat, chars.slice(i, i + 900).join(''), i / 900);
    }
  }
  async function receive({ chat, text }) {
    if (text === '/status') return reply(chat, binding.busy ? 'ViviPI · busy' : 'ViviPI · ready');
    if (text === '/help') return reply(chat, 'ViviPI · send text / 发送文字 · /status · /stop');
    if (text === '/stop') return reply(chat, await agent.stop(binding) ? 'Stopped' : 'No active IM turn');
    if (binding.busy) return reply(chat, 'ViviPI · busy · /stop');
    binding.busy = true;
    try {
      const result = await agent.turn(binding, { text: text.replace(/^\/pi\s+/, '') }, signal)
        .catch(() => 'Check ViviPI on your desktop / 请在电脑上查看会话');
      await reply(chat, result);
    } finally { binding.busy = false; }
  }
  async function poll() {
    const rows = await transport.read(settings, record.cursor);
    signal.throwIfAborted();
    const pending = [];
    for (const row of rows) {
      const cursor = row.cursor;
      if (cursor?.time && cursor.time === record.cursor?.time) {
        record.cursor.ids = [...new Set([...record.cursor.ids, ...cursor.ids])];
      } else if (cursor != null) record.cursor = cursor;
      if (row.sender !== settings.sender || !row.chat || typeof row.text !== 'string' || !row.text.trim()) continue;
      if (['telegram','wechat'].includes(channel) && !(row.time >= record.since)) continue;
      const id = JSON.stringify(row.id ?? cursor?.ids ?? cursor);
      if (!id || record.seen.includes(id)) continue;
      record.seen = [...record.seen.slice(-255), id];
      pending.push({ chat: row.chat, text: row.text.trim() });
    }
    if (rows.length) await persist(record);
    signal.throwIfAborted();
    binding.status = 'running';
    for (const message of pending) {
      void receive(message).catch(() => { binding.status = 'replyFailed'; });
    }
  }
  binding.done = (async () => {
    while (!signal.aborted) {
      try { await poll(); } catch { binding.status = 'retrying'; }
      if (signal.aborted) break;
      await wait(binding.status === 'retrying' ? 10000 : channel === 'slack' ? 60000 : 1500,
        undefined, { signal }).catch(() => {});
    }
  })();
  return binding;
}
