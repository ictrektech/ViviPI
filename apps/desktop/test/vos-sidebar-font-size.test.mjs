import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { loadStyles } from "./helpers/styles.mjs";

const styles = await loadStyles();

test("the VOS host row uses the same type step as the primary navigation items", async () => {
  const source = await readFile(
    new URL("../src/components/VosSidebar.tsx", import.meta.url),
    "utf8",
  );
  const row = source.match(/const row = \{[\s\S]*?\} as const;/)?.[0] ?? "";
  const item = [...styles.matchAll(/\.sidebar-primary-item\s*\{[^}]*\}/g)]
    .map((match) => match[0])
    .find((block) => /font-size:/.test(block)) ?? "";
  assert.match(row, /fontSize:'var\(--text-md\)'/);
  assert.match(item, /font-size:\s*var\(--text-md\)/);
});
