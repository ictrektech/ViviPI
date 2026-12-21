import { createDesktopChatRoute } from './vivi-vos-chat.mjs';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
function schedulerAsrModels(catalog) {
  if (!Array.isArray(catalog.models)) throw new Error('Invalid V-Scheduler model catalog.');
  return catalog.models.flatMap(({ id, qualified, name, kind, endpoints, capabilities }) => {
    const methods = Array.isArray(endpoints) ? endpoints.map((entry) => String(entry).replace(/^\/?(?:v1\/)?/, '')) : [];
    const kinds = [kind, ...(Array.isArray(capabilities) ? capabilities : [])].map((entry) => String(entry).toLowerCase());
    if (!methods.includes('audio/transcriptions') && (methods.length || !kinds.some((entry) => ['asr', 'transcription'].includes(entry)))) return [];
    const qualifiedId = qualified ?? id;
    return typeof qualifiedId === 'string' && qualifiedId ? [{ id: qualifiedId, name: name || qualifiedId }] : [];
  });
}

const MAX_AUDIO_BYTES = 12 * 1024 * 1024;
const routePrefix = '/api/com.ictrek.v-scheduler';
const transcriptionPath = '/v1/audio/transcriptions';

async function audioForm(req) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.startsWith('multipart/form-data;')) throw new Error('Audio must be submitted as multipart form data.');
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > MAX_AUDIO_BYTES) throw new Error('Audio exceeds the transcription size limit.');
    chunks.push(chunk);
  }
  return new Response(Buffer.concat(chunks), { headers: { 'content-type': contentType } }).formData();
}

export async function startVosAsrBridge({ hosts, request }) {
  const key = randomBytes(32).toString('hex');
  const chat = createDesktopChatRoute(request);
  // A change between reading the host list and the next poll must not get lost.
  let revision = 0;
  const pending = new Set();
  function invalidateModels() {
    revision++;
    for (const wake of pending) wake();
  }
  const readModels = async (host) => {
    const response = await request(host, routePrefix + '/api/v1/models');
    if (!response.ok) throw new Error('V-Scheduler model discovery failed.');
    const catalog = await response.json();
    return schedulerAsrModels(catalog).filter(({ id }) => id.length <= 460);
  };
  const server = createServer(async (req, res) => {
    function reply(status, body) {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    }
    try {
      const anthropicRequest = /\/v1\/messages(?:\?|$)/u.test(req.url);
      if (req.headers.authorization !== 'Bearer ' + key && !(anthropicRequest && req.headers['x-api-key'] === key)) {
        return reply(401, { error: 'Invalid desktop V-Scheduler authorization.' });
      }
      if (req.method === 'GET' && req.url === '/v1/chat/providers') {
        if (req.headers['x-vivi-revision'] === String(revision)) {
          await new Promise(resolve => {
            function wake() {
              clearTimeout(timer);
              pending.delete(wake);
              res.off('close', wake);
              resolve();
            }
            const timer = setTimeout(wake, 30_000);
            pending.add(wake);
            res.once('close', wake);
          });
          if (res.destroyed) return;
        }
        res.setHeader('x-vivi-revision', String(revision));
      }
      const available = (await hosts()).filter((host) => host.password);
      if (req.method === 'GET' && req.url === '/v1/audio/models') {
        const results = await Promise.allSettled(available.map(async (host) => {
          const models = await readModels(host);
          return models.map((model) => ({
            id: host.id + ':' + model.id,
            name: [host.name, host.username].filter(Boolean).join(' · ') + ' · ' + model.name,
          }));
        }));
        if (results.length && results.every((result) => result.status === 'rejected')) {
          return reply(502, { error: 'No configured VOS host answered the V-Scheduler model request.' });
        }
        return reply(200, { data: results.flatMap((result) => result.status === 'fulfilled' ? result.value : []) });
      }
      if (req.url !== transcriptionPath) return await chat(req, res, available, reply);
      if (req.method !== 'POST') return reply(405, { error: 'Use POST for transcription.' });
      const incoming = await audioForm(req);
      const selection = incoming.get('model');
      const separator = typeof selection === 'string' ? selection.indexOf(':') : -1;
      const host = separator > 0 ? available.find((host) => host.id === selection.slice(0, separator)) : null;
      if (!host) return reply(404, { error: 'The selected VOS host is unavailable.' });
      const model = selection.slice(separator + 1);
      if (!(await readModels(host)).some((entry) => entry.id === model)) {
        return reply(404, { error: 'The selected ASR model is unavailable on this VOS host.' });
      }
      const file = incoming.get('file');
      if (!(file instanceof Blob) || file.size === 0) return reply(400, { error: 'The audio file is missing.' });
      const body = new FormData();
      body.set('file', file, 'dictation.wav');
      body.set('model', model);
      for (const name of ['language', 'prompt', 'response_format']) {
        const value = incoming.get(name);
        if (typeof value === 'string' && value) body.set(name, value.slice(0, 2000));
      }
      const controller = new AbortController();
      res.once('close', () => controller.abort());
      const upstream = await request(host, routePrefix + transcriptionPath, { method: 'POST', body, signal: controller.signal });
      if (!upstream.ok) return reply(upstream.status, { error: 'V-Scheduler transcription failed on ' + host.name + '.' });
      const result = await upstream.json();
      if (typeof result.text !== 'string') return reply(502, { error: 'V-Scheduler returned an invalid transcription.' });
      return reply(200, { text: result.text });
    } catch (error) {
      if (!res.headersSent && !res.destroyed) reply(502, { error: String(error.message || 'Could not connect to V-Scheduler.') });
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  server.unref();
  return { origin: 'http://127.0.0.1:' + server.address().port, key, invalidateModels, close: () => { server.close(); invalidateModels(); } };
}
