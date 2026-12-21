// Local only. No LAN listener or browser access is required.
export function createIM({ call, confirm, workspace, subscribe }) {
  const bindings = new Map();
  const key = (host, channel) => JSON.stringify([host.id, channel]);
  const request = (method, path, body = {}, requireActive = () => {}) => ({
    method, path, query: new URLSearchParams(), body, deviceId: 'vivipi-im',
    canApproveTools: () => false, requireActive,
  });
  async function sessions() {
    const req = request('GET', '/v1/sessions');
    const result = [];
    for (;;) {
      const page = await workspace.handle(req, null);
      for (const row of page.items) if (!row.readOnly && !row.archived) {
        result.push({ id: row.id, title: row.title, project: row.projectLabel });
      }
      if (!page.nextCursor) return result;
      req.query.set('cursor',page.nextCursor);
    }
  }
  async function turn(binding, message, signal) {
    const { session, host, channel } = binding;
    const check = () => signal.throwIfAborted();
    if (!await confirm(binding, message.text, false)) return 'ViviPI declined';
    check();
    const path = '/v1/sessions/' + encodeURIComponent(session.id) + '/turns';
    let selected;
    const early = [];
    let answer = '';
    const result = Promise.withResolvers();
    function observe(event) {
      if (event.type === 'message_end' && event.message.role === 'assistant') answer = event.message.content;
      if (event.type === 'agent_end' || event.type === 'error') {
        result.resolve(event.type === 'error' ? '' : answer);
      }
    }
    const off = subscribe(envelope => {
      if (envelope.sessionId !== session.id || envelope.parentToolCallId || !envelope.turnId) return;
      if (!['message_end','agent_end','error'].includes(envelope.event.type)) return;
      if (!selected) early.push(envelope);
      else if (selected === envelope.turnId) observe(envelope.event);
    });
    try {
      const req = request('POST',path,{ text: message.text },check);
      const sent = await workspace.handle(req, message.id);
      selected = sent.id;
      for (const item of early) if (item.turnId === selected) observe(item.event);
      check();
      signal.addEventListener('abort', () => result.resolve(''), { once: true });
      const text = (await result.promise)?.trim();
      check();
      if (!text || text.length > 6000) return 'Check ViviPI on your desktop';
      return await confirm({ session, host, channel }, text, true) ? text : 'ViviPI declined';
    } finally {
      off();
    }
  }
  function stop(host, channel) {
    for (const [id, binding] of bindings) {
      if (binding.host.id !== host.id || (channel && binding.channel !== channel)) continue;
      bindings.delete(id);
      binding.controller.abort();
      void call(binding.host,{ op:'stop',channel:binding.channel,lease:binding.lease }).catch(() => {});
    }
  }
  async function poll(binding) {
    const { host, channel, lease, controller } = binding;
    const { signal } = controller;
    const send = data => call(host,{ channel,lease,...data });
    try {
      while (!signal.aborted) {
        const { message } = await send({ op:'poll' });
        if (message === undefined) throw Error("Invalid bot response");
        if (signal.aborted || !message) continue;
        const deadline = AbortSignal.any([signal,AbortSignal.timeout(110000)]);
        void turn(binding,message,deadline).catch(() => 'ViviPI unavailable').then(text => {
          if (!deadline.aborted) return send({ op:'reply',id:message.id,text });
        }).catch(() => controller.abort());
      }
    } finally {
      if (bindings.get(key(host,channel)) === binding) stop(host,channel);
    }
  }
  return {
    stop,
    async handle(host,{ op,channel,sessionId }) {
      if (op === 'stop') stop(host,channel);
      if (op === 'bind') {
        const session = (await sessions()).find(item => item.id === sessionId);
        if (!session || bindings.has(key(host,channel))) throw Error('Invalid binding');
        const { lease } = await call(host,{ op,channel });
        if (!lease) throw Error('ViviPI IM unavailable');
        const binding = { host,channel,session,lease,controller:new AbortController() };
        bindings.set(key(host,channel),binding);
        void poll(binding).catch(() => {});
      }
      const { channels } = await call(host,{ op:'list' });
      return {
        bots: channels.map(channel => ({ channel, session: bindings.get(key(host,channel))?.session })),
        sessions: await sessions(),
      };
    },
  };
}
