import { app } from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { HostProcess } from "./host-process";
import type { UserSkillRecord } from "@pi-desktop/shared";
import type { LoadedSkillDocument } from "./skill-document";

interface DesktopIM {
  requestIM(win: Electron.BrowserWindow, command: string, input: unknown, zh: boolean): Promise<unknown>;
  attachIM(workspace: import("./lan-webui/workspace").LanWorkspace,
    subscribe: typeof import("./lan-webui/agent-tap").onLanAgentEvent, render: (value: string) => string): void;
}
interface Desktop {
  setControlAccounts(accounts: import("./oauth").VendorOAuth, codex: typeof import("./live-voice/auth-resolver").resolveCodexRequestAuth): void;
  start(host: HostProcess, onCatalogChanged: () => void): Promise<void>;
  checkUpdates(locale: string): Promise<void>;
  setLocale(locale: string): void;
  showVosHosts(): Promise<void>;
  vosSidebar(owner: Electron.BrowserWindow, input: unknown, locale: string): Promise<unknown>;
  showOpenMail(locale: string, task?: unknown): Promise<void>;
  showMiniSkydive(): Promise<void>;
  documents(): Promise<Array<{ record: UserSkillRecord; document: LoadedSkillDocument }>>;
}
export function desktop(): Promise<Desktop> {
  const root = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "../..");
  const url = pathToFileURL(join(root, "vivi", "vos", "vivi-vos-hosts.mjs")).href;
  return import(/* @vite-ignore */ url);
}

export function desktopIM(): Promise<DesktopIM> {
  const root = app.isPackaged ? process.resourcesPath : join(app.getAppPath(), "../..");
  const url = pathToFileURL(join(root, "vivi", "im", "main.mjs")).href;
  return import(/* @vite-ignore */ url);
}
