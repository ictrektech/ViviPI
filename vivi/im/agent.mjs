import { randomUUID } from 'node:crypto';

export function createAgent(workspace, subscribe) {
  const request = (method, path, body = {}, requireActive = () => {}) => ({
    method, path, query: new URLSearchParams(), body, deviceId: 'vivipi-im',
    canApproveTools: () => false, requireActive,
  });
  async function sessions() {
    const req = request('GET', '/v1/sessions');
    const result = [];
    for (;;) {
      const page = await workspace.handle(req, null);
      for (const row of page.items) if (!row.readOnly && !row.archived && !row.projectArchived) {
        result.push({ id: row.id, title: row.title, project: row.projectLabel });
      }
      if (!page.nextCursor) return result;
      req.query.set('cursor',page.nextCursor);
    }
  }
  async function turn(binding, message, signal, progress) {
    const { session } = binding;
    const check = () => signal.throwIfAborted();
    check();
    const path = '/v1/sessions/' + encodeURIComponent(session.id) + '/turns';
    let selected;
    const early = [];
    let answer = '', messageId;
    const result = Promise.withResolvers();
    const abort = () => result.resolve('');
    function observe(event) {
      if (event.type === 'message_update' && event.message?.role === 'assistant' && progress) {
        if (messageId !== event.message.id || event.stream !== 'delta') answer = event.message.content ?? '';
        messageId = event.message.id;
        if (event.stream === 'delta') answer = (event.resetText ? '' : answer) + (event.deltaText ?? '');
        if (answer && !signal.aborted) progress(answer);
      }
      if (event.type === 'message_end' && event.message.role === 'assistant') answer = event.message.content;
      if (event.type === 'agent_end' || event.type === 'error') {
        result.resolve(event.type === 'error' ? '' : answer);
      }
    }
    const off = subscribe(envelope => {
      if (!envelope.event || envelope.sessionId !== session.id || envelope.parentToolCallId || !envelope.turnId) return;
      if (!['message_end','agent_end','error'].includes(envelope.event.type) && !(progress && envelope.event.type === 'message_update')) return;
      if (!selected) early.push(envelope);
      else if (selected === envelope.turnId) observe(envelope.event);
    });
    try {
      const req = request('POST',path,{ text: message.text },check);
      const sent = await workspace.handle(req, randomUUID());
      selected = binding.turnId = sent.id;
      for (const item of early) if (item.turnId === selected) observe(item.event);
      check();
      signal.addEventListener('abort', abort, { once: true });
      const text = (await result.promise)?.trim();
      check();
      if (!text) return 'Check ViviPI on your desktop';
      return text;
    } finally {
      signal.removeEventListener('abort', abort);
      binding.turnId = undefined;
      off();
    }
  }
  async function stop(binding) {
    if (!binding.turnId) return false;
    const req = request('POST', '/v1/turns/' + encodeURIComponent(binding.turnId) + ':interrupt',
      { sessionId: binding.session.id });
    return (await workspace.handle(req, randomUUID())).stopped;
  }
  async function create() {
    return workspace.handle(request('POST', '/v1/sessions', { projectId: null }), randomUUID());
  }
  async function select(session, model, signal) {
    const path = '/v1/sessions/' + encodeURIComponent(session.id);
    const catalog = await workspace.handle(request('GET', path + '/models'), null);
    const matches = item => item?.providerId === model.providerId && item.modelId === model.modelId;
    if (!catalog.items.some(matches)) throw Error('Model unavailable');
    if (!matches(catalog.selected)) {
      const check = () => signal.throwIfAborted();
      check();
      await workspace.handle(request('POST',path+'/model',{...model,revision:catalog.revision},check),randomUUID());
      const updated = await workspace.handle(request('GET',path+'/models'),null);
      if (!matches(updated.selected)) throw Error('Model mismatch');
    }
  }
  const models = async () => (await workspace.botModels()).map(({providerId,modelId,providerLabel,label}) => ({
    label: (providerLabel || providerId) + ' · ' + (label || modelId), value:{providerId,modelId}
  }));
  return { sessions, turn, stop, create, select, models };
}
