import assert from "node:assert/strict";
import test from "node:test";
import { startVosAsrBridge } from "./vos/vivi-vos-asr.mjs";
import { vosOrigin, vosRequest } from "./vos/vivi-vos-client.mjs";
import { vosLifecycleRequest } from "./vos/vivi-vos-apps.mjs";

test("LAN VOS connections validate origin and disallow forwarding credentials to redirects", async () => {
  const origin = vosOrigin("192.168.1.35");
  assert.equal(origin, "https://192.168.1.35:1180");
  assert.throws(() => vosOrigin("http://192.168.1.35"));
  let calls = 0;
  const transport = async (url, options) => {
    calls++;
    assert.equal(url, origin + "/v1000/app/list");
    assert.equal(options.redirect, "error");
    assert.equal(options.headers.get("authorization"), "Bearer stub");
    return Response.json({ code: 0 });
  };
  await vosRequest(transport, origin, "/v1000/app/list", { token: "stub" });
  await assert.rejects(vosRequest(transport, origin, "/\\example.com/api", { token: "stub" }));
  assert.equal(calls, 1);
});

test("the selected LAN model owns the transcription request", async (t) => {
  const configured = [{ id: "host-a", name: "Office", username: "alice", password: "os-encrypted" }, { id: "host-b", name: "Office", username: "bob", password: "os-encrypted" }];
  const sent = [];
  const relay = await startVosAsrBridge({
    hosts: async () => configured,
    request: async (host, path, options) => {
      assert.match(path, /^\/api\/com\.ictrek\.v-scheduler\//u);
      if (!options) return Response.json({ models: [{ id: "a:transcribe", kind: "asr" }, { id: "text-only", kind: "chat" }] });
      sent.push(host.id);
      assert.equal(options.body.get("model"), "a:transcribe");
      return Response.json({ text: "LAN transcription" });
    },
  });
  t.after(relay.close);
  const models = relay.origin + "/v1/audio/models";
  assert.equal((await fetch(models)).status, 401);
  const headers = { authorization: "Bearer " + relay.key };
  const reply = await (await fetch(models, { headers })).json();
  assert.deepEqual(reply.data.map((model) => model.id), ["host-a:a:transcribe", "host-b:a:transcribe"]);
  const audio = new FormData();
  assert.match(reply.data[1].name, /^Office · bob · /);
  audio.set("model", "host-b:a:transcribe");
  audio.set("file", new Blob(["synthetic audio"], { type: "audio/wav" }), "clip.wav");
  const transcription = await fetch(relay.origin + "/v1/audio/transcriptions", { method: "POST", headers, body: audio });
  assert.deepEqual(await transcription.json(), { text: "LAN transcription" });
  configured.pop();
  const removed = await fetch(relay.origin + "/v1/audio/transcriptions", { method: "POST", headers, body: audio });
  assert.equal(removed.status, 404);
  assert.deepEqual(sent, ["host-b"]);
});

test("desktop uninstall keeps persistent VOS data", () => {
  assert.deepEqual(vosLifecycleRequest("uninstall", { appId: "com.ictrek.zcode", remove_data: true }), {
    path: "/v1000/app/uninstall_async", json: { app_id: "com.ictrek.zcode", remove_data: false },
  });
});

test("the LAN chat catalog keeps model requests on the selected host", async (t) => {
  const hostA = { id: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", name: "Office", username: "alice", password: "fixture" };
  const hostB = { id: "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb", name: "Office", username: "bob", password: "fixture" };
  const forwarded = [];
  const configured = [hostA, hostB];
  const relay = await startVosAsrBridge({
    hosts: async () => configured,
    request: async (host, path, options) => {
      if (path.endsWith("/api/v1/models")) {
        return Response.json({ models: [
          { id: "auto", kind: "chat", endpoints: ["chat/completions"] },
          { id: host.id, endpoints: ["messages"], capabilities: ["vision"] },
          { id: "asr", kind: "asr" },
        ] });
      }
      assert.equal(path, "/api/com.ictrek.v-scheduler/v1/" +
        (JSON.parse(options.body).model === "auto" ? "chat/completions" : "messages"));
      forwarded.push({ host: host.id, model: JSON.parse(options.body).model });
      return new Response("data: complete\n\n", { headers: { "content-type": "text/event-stream" } });
    },
  });
  t.after(relay.close);
  const headers = { authorization: "Bearer " + relay.key };
  const { data } = await (await fetch(relay.origin + "/v1/chat/providers", { headers })).json();
  assert.deepEqual(data.map((host) => host.name), ["Office · alice", "Office · bob"]);
  assert.deepEqual(data.map((host) => host.models.map((model) => model.id)), [
    ["auto", hostA.id], ["auto", hostB.id],
  ]);

  const url = relay.origin + "/_vivicode/scheduler/" + hostB.id + "/v1/messages?beta=true";
  const prompt = (model) => fetch(url, {
    method: "POST",
    headers: { "x-api-key": relay.key, "content-type": "application/json" },
    body: JSON.stringify({ model, stream: true }),
  });
  assert.equal((await prompt(hostA.id)).status, 404);
  const response = await prompt(hostB.id);
  assert.equal(response.headers.get("content-type"), "text/event-stream");
  assert.equal(await response.text(), "data: complete\n\n");
  const auto = () => fetch(url.replace("messages?beta=true", "chat/completions"), {
    method: "POST", headers, body: JSON.stringify({ model: "auto" }),
  });
  assert.equal(await (await auto()).text(), "data: complete\n\n");
  configured.pop();
  assert.equal((await auto()).status, 404);
  assert.deepEqual(forwarded, [{ host: hostB.id, model: hostB.id }, { host: hostB.id, model: "auto" }]);
});

test("auto stays selectable with a mixed OCR and chat catalog", async () => {
  const { schedulerModels } = await import("./vos/vivi-vos-chat.mjs");
  const mixed = { kind: "chat", endpoints: ["chat/completions", "ocr"], capabilities: ["ocr"] };
  const models = schedulerModels({ models: [
    { ...mixed, id: "auto" },
    { ...mixed, id: "ocr-only" },
    { kind: "asr", id: "speech" },
  ] });
  assert.deepEqual(models.map((model) => model.id), ["auto"]);
});

test("a network handoff retries one read, never a login or certificate failure", async () => {
  const origin = vosOrigin("192.168.1.35");
  let calls = 0;
  const transport = async () => {
    calls++;
    if (calls !== 2) throw new Error("net::ERR_NETWORK_CHANGED");
    return Response.json({ code: 0 });
  };
  await vosRequest(transport, origin, "/ping");
  assert.equal(calls, 2);
  await assert.rejects(vosRequest(transport, origin, "/v1000/user/login", { json: {} }));
  assert.equal(calls, 3);
  await assert.rejects(vosRequest(async () => {
    calls++;
    throw new Error("net::ERR_CERT_AUTHORITY_INVALID");
  }, origin, "/ping"));
  assert.equal(calls, 4);
});

test("Electron AbortError retries only when the read deadline elapsed", async (t) => {
  const origin = vosOrigin("192.168.1.35");
  let calls = 0;
  t.mock.method(AbortSignal, "timeout", () => ++calls === 1 ? AbortSignal.abort() : new AbortController().signal);
  const transport = async (_url, { signal }) => {
    signal.throwIfAborted();
    return Response.json({ code: 0 });
  };
  await vosRequest(transport, origin, "/ping");
  assert.equal(calls, 2);
  await assert.rejects(vosRequest(async () => {
    throw new DOMException("cancelled", "AbortError");
  }, origin, "/ping"));
  assert.equal(calls, 3);
});

test("auto tool replies retain the agent session only on the same host", async (t) => {
  const hosts = ["a", "b"].map((letter) => ({ id: letter.repeat(36), password: "fixture" }));
  const seen = [];
  const relay = await startVosAsrBridge({
    hosts: async () => hosts,
    request: async (_host, path, options) => {
      if (path.endsWith("/models")) return Response.json({ models: [{ id: "auto", kind: "chat" }] });
      seen.push(options.headers["x-vscheduler-session-id"]);
      return Response.json({ choices: [] });
    },
  });
  t.after(relay.close);
  for (const [host, session, role] of [[0, "one", "user"], [0, "one", "tool"], [1, "one", "user"], [0, "two", "user"]]) {
    const url = relay.origin + "/_vivicode/scheduler/" + hosts[host].id + "/v1/chat/completions";
    const response = await fetch(url, {
      method: "POST",
      headers: { authorization: "Bearer " + relay.key, "x-session-id": session },
      body: JSON.stringify({ model: "auto", messages: [{ role, content: "test" }] }),
    });
    assert.equal(response.status, 200);
    await response.json();
  }
  assert.match(seen[0], /^[a-f0-9]{64}$/);
  assert.equal(seen[0], seen[1]);
  assert.equal(new Set(seen).size, 3);
});

test("local skills need no VOS login and app mentions stay bound to the selected account", async (t) => {
  const { mkdtemp, readFile, rm, readdir } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { appSkillName, startAgentSkills } = await import("./vos/vivi-vos-skills.mjs");
  const root = await mkdtemp(join(tmpdir(), "vivi-agent-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  let hosts = [];
  let approved = false;
  let repair = false;
  const bridge = await startAgentSkills({
    root,
    reimbursement: resolve("vivi/vos/reimbursement"),
    hosts: async () => hosts,
    approve: async () => approved,
    approveRepair: async () => repair,
    call: async (host, route, options) => route.startsWith("/v1000/app/list")
      ? { data: [{ app_id: "com.ictrek.hybrag" }] }
      : { user: host.username, route, json: options?.json },
  });
  t.after(() => bridge.close());
  await bridge.refresh();
  assert.deepEqual(await readdir(bridge.dir), ["reimbursement"]);
  hosts = ["alice", "bob"].map((username, i) => ({
    id: String(i).repeat(12), name: "LAN", username, origin: "https://example.test", password: "encrypted",
  }));
  await bridge.refresh();
  const name = appSkillName(hosts[0], "com.ictrek.hybrag");
  const read = (file) => readFile(join(bridge.dir, name, file), "utf8");
  const skill = await read("SKILL.md");
  assert.match(skill, /alice/);
  assert.doesNotMatch(skill, /bob|encrypted/);
  const url = skill.match(/http:\/\/127\.0\.0\.1:\d+\/vivi-hybrag-[a-f0-9]+/)[0];
  const authorization = (await readFile(join(root, name + ".curl"), "utf8")).match(/Bearer [a-f0-9]+/)[0];
  const headers = { authorization };
  assert.equal((await fetch(url)).status, 403);
  assert.equal((await fetch(url, { headers })).status, 403);
  approved = true;
  assert.equal((await (await fetch(url, { headers })).json()).user, "alice");
  const search = async (ids) => fetch(url, {
    headers, method: "POST", body: JSON.stringify({ query: "VOS", knowledge_base_ids: ids }),
  });
  assert.equal((await search(["../other"])).status, 400);
  assert.deepEqual(await (await search(["kb", "kb"])).json(), {
    user: "alice", route: "/app/com.ictrek.hybrag/api/v1/knowledge-search",
    json: { query: "VOS", knowledge_base_ids: ["kb"], match_count: 6 },
  });
  const hostSkill = appSkillName(hosts[0], null);
  const guide = await readFile(join(bridge.dir, hostSkill, "SKILL.md"), "utf8");
  assert.match(guide, /VOS诊断与修复/);
  assert.equal((await fetch(url + "/restart", { method: "POST", headers })).status, 403);
  repair = true;
  assert.equal((await fetch(url + "/restart", { method: "POST", headers })).status, 200);
  hosts = hosts.slice(1);
  assert.equal((await fetch(url, { headers })).status, 410);
  await bridge.refresh();
  assert.equal((await fetch(url, { headers })).status, 403);
  await assert.rejects(read("SKILL.md"), { code: "ENOENT" });
});

test("mapped HTTPS is independent of SSH and credential-free internal HTTP", async t => {
  const { checkHttp, checkSsh, connectionOptions } = await import("./vos/vivi-vos-ports.mjs");
  const { createServer } = await import("node:http");
  const { EventEmitter } = await import("node:events");
  assert.equal(vosOrigin("https://example.test"), "https://example.test:1180");
  assert.equal(vosOrigin("example.test:8443"), "https://example.test:8443");
  assert.equal(vosOrigin("example.test", "9443"), "https://example.test:9443");
  assert.equal(vosOrigin("https://example.test:443"), "https://example.test");
  assert.throws(() => vosOrigin("example.test", 0));
  assert.deepEqual(connectionOptions({}), { sshUser:"", sshPort:22, debugPort:1182 });
  const http = createServer((req,res) => {
    assert.equal(req.url, "/ping");
    assert.equal(req.headers.authorization, undefined);
    assert.equal(req.headers.cookie, undefined);
    res.end("pong");
  });
  await new Promise(resolve => http.listen(0, "127.0.0.1", resolve));
  t.after(() => http.close());
  const host = { origin: vosOrigin("127.0.0.1", "9443"), password:"encrypted", sshUser:"vivibit", sshPort:2200, debugPort:http.address().port };
  assert.equal(await checkHttp(host), 200);
  class Stub extends EventEmitter {
    connect(options) {
      assert.equal(options.port, 2200);
      assert.equal(options.username, "vivibit");
      assert.equal(options.password, undefined);
      options.hostVerifier(Buffer.from("fixture"), accepted => this.emit(accepted ? "ready" : "error"));
    }
    end() { this.emit("close"); }
  }
  await assert.rejects(checkSsh(Stub, host, {}, async () => false));
  assert.equal(await checkSsh(Stub, host, {}, async digest => digest.startsWith("SHA256:")), true);
  assert.equal(host.origin, "https://127.0.0.1:9443");
});

test("SSH requires per-command consent and rejects stale, cross-host or invalid operations", async () => {
  const { sshSessions, sshOperation } = await import("./vos/vivi-vos-ports.mjs");
  const { EventEmitter } = await import("node:events");
  const connections = sshSessions(() => {});
  const client = new EventEmitter();
  client.destroy = () => client.emit("close");
  const calls = [];
  client.exec = (command, cb) => {
    calls.push(command);
    const stream = new EventEmitter();
    stream.stderr = new EventEmitter();
    stream.end = () => stream.emit("close", 0);
    cb(null, stream);
  };
  connections.connect("a", client);
  assert.equal(sshOperation("restart-service", "a;b"), null);
  assert.equal(sshOperation("set-memory", "a", -1), null);
  assert.equal(sshOperation("shell", "a"), null);
  const command = sshOperation("set-cpus", "sample", 2);
  assert.equal((await connections.run({id:"a"}, command, async () => false)).error, "cancelled");
  assert.equal((await connections.run({id:"b"}, command, async () => true)).error, "ssh_disconnected");
  assert.equal((await connections.run({id:"a"}, command, async () => true)).exitCode, 0);
  const stale = await connections.run({id:"a"}, command, async () => {
    connections.disconnect("a");
    return true;
  });
  assert.equal(stale.error, "ssh_disconnected");
  assert.deepEqual(calls, ["docker update --cpus 2 sample"]);
  connections.close();
});

test("saving and removing a VOS host wake chat discovery without waiting for a poll", async t => {
  let hosts = [];
  const relay = await startVosAsrBridge({
    hosts: async () => hosts,
    request: async () => Response.json({ models: [{ id: "auto", kind: "chat", endpoints: ["chat/completions"] }] }),
  });
  t.after(relay.close);
  const list = revision => fetch(relay.origin + "/v1/chat/providers", {
    headers: { authorization: "Bearer " + relay.key, "x-vivi-revision": revision },
    signal: AbortSignal.timeout(3000),
  });
  const first = await list("");
  assert.deepEqual((await first.json()).data, []);
  const next = list(first.headers.get("x-vivi-revision"));
  await new Promise(resolve => setTimeout(resolve, 80));
  hosts = [{id:"33333333-3333-3333-3333-333333333333",name:"Lab",username:"alice",password:"fixture"}];
  relay.invalidateModels();
  const added = await next;
  assert.equal((await added.json()).data[0].models[0].id, "auto");
  hosts = [];
  relay.invalidateModels();
  const removed = await list(added.headers.get("x-vivi-revision"));
  assert.deepEqual((await removed.json()).data, []);
});
