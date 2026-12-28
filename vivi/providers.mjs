const styles = new Map([
  ['openai-chat-completions', 'chat_completions'],
  ['openai-responses', 'responses'],
  ['anthropic-messages', 'anthropic_messages'],
]);
const managed = /^http:\/\/127\.0\.0\.1:\d+\/_vivicode\/scheduler\/([a-f0-9-]{36})\/v1$/;

export async function syncCatalog(host, bridge, catalog, onCatalogChanged) {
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
          models: page.map(m => ({id:m.id, thinkingLevels:[], supportsImages:m.vision === true, availableForSubagents:prior?.models?.find(model=>model.id===m.id)?.availableForSubagents ?? true})),
        };
        if (prior) await host.call('providers.update', {...input,id:prior.id,enabled:true});
        else await host.call('providers.create',input);
        previous.delete(vendorKey);
      }
    }
  }
  for (const p of previous.values()) await host.call('providers.delete',{id:p.id});
  onCatalogChanged?.();
}

export async function miniProviders(host, accounts, selection) {
  const {providers} = await host.call('providers.list',{includeDisabled:false});
  const direct = {};
  const runtime = [];
  const protocol = new Map([...styles].map(([wire,style])=>[style,wire]));
  for (const p of providers) {
    if (!p.enabled || managed.test(p.baseUrl)) continue;
    if (selection && JSON.parse(selection)[0] !== p.id) continue;
    if (p.hasOauth && accounts) {
      const offered = await accounts.listModels(p.id).catch(()=>[]);
      for (const option of offered) {
        const model = option.modelId;
        const id = JSON.stringify([p.id,model,option.baseUrl]);
        if (selection && selection !== id) continue;
        const declared = p.models?.find(m=>m.id===model);
        if (declared?.supportsImages === false || option.supportsImages === false) continue;
        const codex = option.apiStyle === 'openai_codex_responses';
        const api = codex ? 'openai-responses' : protocol.get(option.apiStyle);
        if (!api || !option.baseUrl) continue;
        const row = {id,model,api,url:option.baseUrl,label:p.name+' · '+model};
        if (codex) {
          if (new URL(option.baseUrl).origin !== 'https://chatgpt.com') continue;
          row.url = 'https://chatgpt.com/backend-api/codex';
          row.codex = true;
        }
        if (selection) {
          const auth = await accounts.resolveAuth(p.id);
          if (auth.baseUrl && new URL(auth.baseUrl).origin !== new URL(row.url).origin) continue;
          if (codex) {
            const { accessToken, accountId } = accounts.codex(auth);
            Object.assign(row,{token:accessToken,headers:{'chatgpt-account-id':accountId,'OpenAI-Beta':'responses=experimental',accept:'text/event-stream'}});
          } else Object.assign(row,{token:auth.apiKey,headers:auth.headers,bearer:true});
        }
        runtime.push(row);
      }
      continue;
    }
    if (p.hasOauth || !p.baseUrl) continue;
    const api = protocol.get(p.apiStyle || (p.protocol === 'openai_compatible' ? 'chat_completions' : ''));
    if (!api) continue;
    if (api !== 'openai-chat-completions') {
      for (const m of p.models) {
        const id = JSON.stringify([p.id,m.id,p.baseUrl]);
        if (m.supportsImages === false || (selection && selection !== id)) continue;
        const row = {id,model:m.id,api,url:p.baseUrl,label:p.name+' · '+m.id};
        if (selection && p.hasSecret) {
          row.token = (await host.call('providers.getSecret',{id:p.id})).value;
          if (!row.token) continue;
        }
        runtime.push(row);
      }
      continue;
    }
    if (selection) continue;
    const apiKey = p.hasSecret ? (await host.call('providers.getSecret',{id:p.id})).value : '';
    if (p.hasSecret && !apiKey) continue;
    direct[p.name + ' · ' + p.id] = {options:{baseURL:p.baseUrl,apiKey},
      models:Object.fromEntries(p.models.map(m => [m.id,m]))};
  }
  return {providers:direct, runtime};
}
