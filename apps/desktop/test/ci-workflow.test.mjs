import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";

const github = new URL("../../../.github/", import.meta.url);
const workflow = await readFile(new URL("workflows/vivipi.yml", github), "utf8");

test("only ViviPI desktop release automation is installed", async () => {
  assert.deepEqual(await readdir(new URL("workflows/", github)), ["vivipi.yml"]);
  assert.equal((await readdir(github)).some(name => /^dependabot\.ya?ml$/.test(name)), false);
  assert.match(workflow, /tags: \['vivipi-v\*'\]/);
  assert.doesNotMatch(workflow, /pull_request|schedule:|branches:|APPSTORE_|FEISHU_/);
});

test("native desktop builds validate the worker and use the packaged runtime", () => {
  for (const pair of ["mac, arch: arm64", "mac, arch: x64", "win, arch: x64"]) {
    assert.ok(workflow.includes("platform: " + pair));
  }
  assert.match(workflow, /python vivi\/miniskydive\/build.py mini-source/);
  assert.match(workflow, /pnpm -C apps\/desktop typecheck/);
  assert.match(workflow, /electron-builder .*--publish never/);
  assert.doesNotMatch(workflow, /platform: linux/);
});

test("sign and publish require a release tag and successful build gates", () => {
  const signing = workflow.split("\n  sign:")[1];
  assert.match(signing, /startsWith\(github.ref, 'refs\/tags\/vivipi-v'\)/);
  assert.match(signing, /needs: desktop/);
  assert.match(signing, /environment: macos-release/);
  assert.match(signing, /git merge-base --is-ancestor HEAD origin\/main/);
  assert.match(signing, /needs: sign/);
  assert.match(signing, /verify-vivipi-macos\.sh[\s\S]*verify-vivipi\.mjs[\s\S]*gh release create/);
});
