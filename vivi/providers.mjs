const styles = new Map([
  ['openai-chat-completions', 'chat_completions'],
  ['openai-responses', 'responses'],
  ['anthropic-messages', 'anthropic_messages'],
]);
const managed = /^http:\/\/127\.0\.0\.1:\d+\/_vivicode\/scheduler\/([a-f0-9-]{36})\/v1$/;

export async function syncCatalog(host, bridge, catalog) {
  const { providers } = await host.call('providers.list', { includeDisabled: true });
  const previous = new Map(providers.filter(p => managed.test(p.baseUrl) && p.vendorKey.startsWith('vivipi-')).map(p => [p.vendorKey, p]));
  for (const row of catalog) {
    if (!Array.isArray(row.models)) {
      for (const [key,p] of previous) if (managed.exec(p.baseUrl)[1] === row.id) {
        previous.delete(key);
        await host.call('providers.update', { id:p.id, enabled:false });
      }
      continue;
    }
    for (const [api, apiStyle] of styles) {
      const models = row.models.filter(m => m.api === api);
      for (let start = 0; start < models.length; start += 64) {
        const vendorKey = 'vivipi-' + row.id + '-' + apiStyle + '-' + start;
        const prior = previous.get(vendorKey);
        const page = models.slice(start, start + 64);
        const input = {
          name: row.name.slice(0,32) + ' · ' + row.id.slice(0,8) + ' · ' + apiStyle + ' ' + (1 + start/64),
          type:'openai_compatible', protocol:'openai_compatible', vendorKey, apiStyle,
          authKind:'api_key_and_base_url', secretValue:bridge.key,
          baseUrl: bridge.origin + '/_vivicode/scheduler/' + row.id + '/v1',
          defaultModelId: page.some(m => m.id === prior?.defaultModelId) ? prior.defaultModelId : page[0].id,
          models: page.map(m => ({id:m.id, thinkingLevels:[], supportsImages:m.vision === true})),
        };
        if (prior) await host.call('providers.update', {...input,id:prior.id,enabled:true});
        else await host.call('providers.create',input);
        previous.delete(vendorKey);
      }
    }
  }
  for (const p of previous.values()) await host.call('providers.delete',{id:p.id});
}

export async function miniProviders(host) {
  const {providers} = await host.call('providers.list',{includeDisabled:false});
  const direct = {};
  for (const p of providers) {
    if (!p.enabled || p.hasOauth || !p.baseUrl || managed.test(p.baseUrl) ||
        p.protocol !== 'openai_compatible' || (p.apiStyle && p.apiStyle !== 'chat_completions')) continue;
    const apiKey = p.hasSecret ? (await host.call('providers.getSecret',{id:p.id})).value : '';
    if (p.hasSecret && !apiKey) continue;
    direct[p.name + ' · ' + p.id] = {options:{baseURL:p.baseUrl,apiKey},
      models:Object.fromEntries(p.models.map(m => [m.id,m]))};
  }
  return {providers:direct};
}
