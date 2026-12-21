import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';
const routes = new Set((
  'chat/completions messages completions responses responses/compact embeddings rerank ocr ' +
  'images/generations images/edits images/variations videos/generations audio/speech ' +
  'audio/transcriptions audio/translations audio/music/generations audio/streaming/transcriptions ' +
  'audio/speakers/identify audio/speakers/verify audio/voices audio/speakers moderations ' +
  'ml/predictions ml/video/structure systemone decisions'
).split(' '));
const base = '/api/com.ictrek.v-scheduler';
export async function inference(req,res,host,request,approve,valid,send) {
  const endpoint = req.headers['x-vivipi-endpoint'];
  if (req.method !== 'POST' || !routes.has(endpoint)) return send(400,{error:'unsupported_endpoint'});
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
    if (/^application\/json(?:;|$)/i.test(type)) model = JSON.parse(body.toString()).model;
    else if (/^multipart\/form-data;/i.test(type)) {
      const form = await new Response(body,{headers:{'content-type':type}}).formData();
      if (form.getAll('model').length === 1) model = form.get('model');
    }
  } catch { return send(400,{error:'invalid_body'}); }
  if (typeof model !== 'string' || !model) return send(400,{error:'model_required'});
  const response = await request(host,base+'/api/v1/models');
  if (!response.ok) return send(502,{error:'catalog_unavailable'});
  const {models} = await response.json();
  const row = models.find(m => (m.qualified ?? m.id) === model);
  if (!row) return send(404,{error:'unknown_model'});
  if (!await approve(host,'V-Scheduler · '+model+' · '+endpoint)) return send(403,{error:'cancelled'});
  if (!await valid()) return send(410,{error:'host_removed'});
  const controller = new AbortController();
  res.once('close',()=>controller.abort());
  const upstream = await request(host,base+'/v1/'+endpoint,{
    method:'POST',headers:{'content-type':type},body,signal:controller.signal,
  });
  res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type') || 'application/octet-stream',
    'cache-control':'no-store','x-content-type-options':'nosniff'});
  if (upstream.body) await pipeline(Readable.fromWeb(upstream.body),res);
  else res.end();
}
