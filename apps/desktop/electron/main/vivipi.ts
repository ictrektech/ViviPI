import { app } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { HostProcess } from "./host-process";
import type { UserSkillRecord } from "@pi-desktop/shared";
import type { LoadedSkillDocument } from "./skill-document";

interface Desktop {
  attachIM(workspace: import("./lan-webui/workspace").LanWorkspace,
    subscribe: typeof import("./lan-webui/agent-tap").onLanAgentEvent): void;
  start(host: HostProcess): Promise<void>;
  checkUpdates(locale: string): Promise<void>;
  showVosHosts(): void;
  showMiniSkydive(): Promise<void>;
  documents(): Promise<Array<{ record: UserSkillRecord; document: LoadedSkillDocument }>>;
}
export function desktop(): Promise<Desktop> {
  const root = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "../..");
  const url = pathToFileURL(join(root, "vivi", "vos", "vivi-vos-hosts.mjs")).href;
  return import(/* @vite-ignore */ url);
}
