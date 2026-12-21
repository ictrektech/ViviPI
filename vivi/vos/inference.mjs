import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
const routes = new Set((
  'chat/completions messages completions responses responses/compact embeddings rerank ocr ' +
  'images/generations images/edits images/variations videos/generations audio/speech ' +
  'audio/transcriptions audio/translations audio/music/generations audio/streaming/transcriptions ' +
  'audio/speakers/identify audio/speakers/verify moderations ' +
  'ml/predictions ml/video/structure systemone decisions'
).split(' '));
const base = '/api/com.ictrek.v-scheduler';
export async function inference(req,res,host,request,approve,valid,send) {
  const endpoint = req.headers['x-vivipi-endpoint'];
  const query = endpoint === 'audio/voices' || endpoint === 'audio/speakers' ||
    /^ml\/video\/structure\/tasks\/[A-Za-z0-9_-]{1,200}$/.test(endpoint);
  if (query ? req.method !== 'GET' : req.method !== 'POST' || !routes.has(endpoint)) return send(400,{error:'unsupported_endpoint'});
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > 64 * 1024 * 1024) return send(413,{error:'too_large'});
    chunks.push(chunk);
  }
  const type = req.headers['content-type'] || '';
  const body = Buffer.concat(chunks);
  let model;
  try {
    if (query || endpoint === 'audio/streaming/transcriptions') {
      model = decodeURIComponent(req.headers['x-vivipi-model'] || '');
    } else if (/^application\/json(?:;|$)/i.test(type)) model = JSON.parse(body.toString()).model;
    else if (/^multipart\/form-data;/i.test(type)) {
      const form = await new Response(body,{headers:{'content-type':type}}).formData();
      if (form.getAll('model').length === 1) model = form.get('model');
    }
  } catch { return send(400,{error:'invalid_body'}); }
  if (typeof model !== 'string' || !model) return send(400,{error:'model_required'});
  const response = await request(host,base+'/api/v1/models');
  if (!response.ok) return send(502,{error:'catalog_unavailable'});
  const {models} = await response.json();
  if (!Array.isArray(models)) return send(502,{error:'catalog_unavailable'});
  const row = models.find(m => (m.qualified ?? m.id) === model);
  if (!row) return send(404,{error:'unknown_model'});
  const headers = {};
  if (!query) headers['content-type'] = type;
  for (const key of ['x-vscheduler-auto-local-only','x-vscheduler-auto-policy','x-vscheduler-auto-task',
    'x-vscheduler-auto-capability','x-vscheduler-session-id']) {
    if (req.headers[key]) headers[key] = req.headers[key];
  }
  const capability = headers['x-vscheduler-auto-capability'];
  if (model === 'auto' && endpoint === 'ml/predictions' &&
      !['image_embedding','face_recognition','person_reid','ocr'].includes(capability)) {
    return send(400,{error:'prediction_capability_required'});
  }
  const scope = [capability,headers['x-vscheduler-auto-local-only'] === 'true' && 'local only'].filter(Boolean);
  if (!await approve(host,['V-Scheduler',model,endpoint,...scope].join(' · '))) return send(403,{error:'cancelled'});
  if (!await valid()) return send(410,{error:'host_removed'});
  const controller = new AbortController();
  res.once('close',()=>controller.abort());
  const suffix = query || endpoint === 'audio/streaming/transcriptions' ? '?model='+encodeURIComponent(model) : '';
  const upstream = await request(host,base+'/v1/'+endpoint+suffix,{
    method:req.method,headers,body:query ? undefined : body,signal:controller.signal,
  });
  for (const key of ['x-vscheduler-auto-model','x-vscheduler-executor-id','x-vscheduler-node-id','retry-after']) {
    const value = upstream.headers.get(key);
    if (value) res.setHeader(key,value);
  }
  res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type') || 'application/octet-stream',
    'cache-control':'no-store','x-content-type-options':'nosniff'});
  if (upstream.body) await pipeline(Readable.fromWeb(upstream.body),res);
  else res.end();
}
