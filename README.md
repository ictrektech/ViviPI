# ViviPI

[Desktop releases](https://github.com/ictrektech/ViviPI/releases) · [Upstream sync](UPSTREAM)

ViviPI is an independent desktop distribution of PI-Desktop. It does not
require VOS. The original project documentation follows the ViviPI notes.

- In Settings → ViviPI → VOS hosts, enter a LAN IP, HTTPS port (default 1180)
  and VOS credentials. Verify the certificate fingerprint with the administrator.
  Connect each account separately. Refresh the host and return to the main
  window to see available models. The picker updates after startup, host refresh
  and verified address changes without restarting ViviPI. The picker shows the model or alias above
  the full route. Long routes and source names wrap. Search and selection
  retain the full model ID. Use the exact host and model, including
  Auto when the scheduler advertises it. Removing a host disconnects its SSH
  session and removes its managed providers. It does not uninstall remote apps.
- In a local agent chat type `/` and search for the host or app. Select its
  app and host by their visible names. If host names collide, check the
  account or address shown in parentheses. Select the diagnostic skill
  before asking for a repair. Approve each operation only
  after checking its target and impact. For SSH choose ictrek, vivibit or
  another account and provide a password or private key. Credentials are
  never guessed. The SSH command set is limited to diagnostics, service and
  container restarts and resource limits.
- For OCR, embeddings, reranking and media use the V-Scheduler skill.
  Select a catalog model and its advertised endpoint. The skill uses a private
  loopback bridge with per-request approval. JSON and multipart POST bodies
  up to 64 MiB are supported. The model field carries the qualified ID.
  Use GET audio/voices, audio/speakers or ml/video/structure/tasks/{task_id} with X-ViviPI-Model set to the percent-encoded qualified ID. Streaming audio transcriptions use the same header with POST. For Auto ml/predictions send X-VScheduler-Auto-Capability with image_embedding, face_recognition, person_reid or ocr. X-VScheduler-Auto-Local-Only: true restricts Auto to local models.
  Placement follows the scheduler catalog. Streaming WebSockets are excluded.
- Settings → ViviPI → IM bots connects the desktop directly to Telegram,
  Feishu, Lark, Discord, Slack, WeChat, WeCom, DingTalk or QQ. Select a
  platform in the settings grid. WeChat displays a QR code and checks
  confirmation automatically. For other platforms, use a dedicated bot
  with message read/send access. Enter its
  credentials, allowed sender and the chat ID where required, or pair WeChat
  by QR. Select a session or choose New session. Confirm on this computer.
  Select a configured bot under My bots to change sessions or disconnect.
  When editing, leave the secret empty to reuse it for the same app ID. Group replies are
  visible to everyone in that chat. Keep ViviPI running and send text from
  your phone. Use /status or /stop for that bot's own turn. Tool approvals
  stay on the desktop. Refresh to check status. Check platform permissions
  and competing consumers if messages fail. Disconnect removes the encrypted
  local binding, leaving running tasks intact. No public IM endpoint, VOS
  login or LAN listener is required. See Usage and API in IM bots.
- Settings → Appearance → Language controls VOS hosts, IM bots, MiniSkydive / Freefall
  and the update dialog. Switching languages keeps unsaved settings in memory.
- Settings → ViviPI → MiniSkydive / Freefall opens the embedded console settings.
  Select an OpenAI Chat Completions vision provider and optionally VOS
  transcription. Allow screen recording, accessibility and microphone when
  needed. Confirming launch enables real desktop input. An external MiniSkydive service uses its own credentials.
- Use Settings → ViviPI → Check ViviPI updates to verify the release
  signature and installer hash. Windows installers are unsigned.

Keep the imported PI Desktop version in the workspace manifests. From clean
main, preview with `bash scripts/update_version.sh --dry-run`. Run without
the flag to commit VERSION and push the vivipi-v trigger. Public releases
append -vos.01 through -vos.99 to the numeric upstream version. Ignore
prerelease labels. Reset the counter only when the numeric version changes.
Users of earlier numeric-only updaters must install the first suffixed
release manually from [GitHub Releases](https://github.com/ictrektech/ViviPI/releases/latest).
The standard desktop updater reads latest-mac.yml on macOS and latest.yml on Windows. Generate both by running `node scripts/vivipi-feed.mjs "$version"` on the final dist directory after signing. The feed compares numeric SemVer revisions while download URLs retain the exact public tag and filenames. Keep ViviPI-update.json for the separate ViviPI settings entry.

The CI builds the pinned MiniSkydive and Freefall sources from VAI modules
on each target. An isolated macos-release job signs and notarizes the Apple silicon
build. The Windows x64 installer remains available. No VOS image, VOS package or store publication is involved.
The desktop integration under vivi/ adapts code from ictrektech/ViviCode
under its included Apache license. Keep upstream copyrights intact.

---

<div align="center">

<img src="docs/public/readme/logo.png" alt="PI-Desktop" width="108" />

# PI-Desktop

### A modular desktop workspace for AI agents

**Bring projects, agents, models, plugins, and workflows into one persistent desktop environment.**

Local-first · Model-agnostic · Plugin-powered · macOS / Windows / Linux

<br />

[![Release](https://img.shields.io/github/v/release/vastsa/PI-Desktop?label=release)](https://github.com/vastsa/PI-Desktop/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/vastsa/PI-Desktop/total?label=downloads)](https://github.com/vastsa/PI-Desktop/releases)
[![Stars](https://img.shields.io/github/stars/vastsa/PI-Desktop?style=flat\&label=stars)](https://github.com/vastsa/PI-Desktop/stargazers)
[![CI](https://github.com/vastsa/PI-Desktop/actions/workflows/ci.yml/badge.svg)](https://github.com/vastsa/PI-Desktop/actions/workflows/ci.yml)
[![License](https://img.shields.io/github/license/vastsa/PI-Desktop)](LICENSE)
[![Reddit](https://img.shields.io/badge/Reddit-r%2FAIUO-FF4500?logo=reddit\&logoColor=white)](https://www.reddit.com/r/AIUO/)

<br />

**[Download](https://github.com/vastsa/PI-Desktop/releases/latest)** ·
[Documentation](https://pi-docs.aiuo.net/) ·
[Build a Plugin](docs/plugin-development.md) ·
[Screenshots](docs/guide/screenshots.md) ·
[简体中文](README.zh-CN.md)

<br />

<img src="docs/public/readme/home.webp" alt="PI-Desktop" width="94%" />

<br />

**Your projects stay local · Your models stay replaceable · Your workspace stays yours**

</div>

> **Current release line: 0.25.x.**

---

## Why PI-Desktop?

Terminal agents are great at execution. IDE agents are great at living inside an editor.

PI-Desktop goes one step further:

> **Give AI agents a persistent, independent, and extensible desktop workspace of their own.**

<table>
<tr>

<td width="25%" valign="top">

### Independent Workspace

No dependency on a specific IDE or terminal.

Projects, sessions, reviews, previews, and agents all live in their own workspace.

</td>

<td width="25%" valign="top">

### Plugin-Powered

Plugins extend more than the agent.

Add panels, views, widgets, tools, MCP servers, themes, and background services.

</td>

<td width="25%" valign="top">

### Agent Orchestration

One agent is not always enough.

Delegate to Subagents or coordinate full Worker Sessions in parallel.

</td>

<td width="25%" valign="top">

### Model Freedom

Cloud models, local models, custom gateways, compatible APIs.

Switch models without rebuilding your workflow.

</td>

</tr>
</table>

<div align="center">

**It is not a wrapper around one model. It is not another IDE extension.**

### It is a desktop platform for agent workflows.

</div>

---

## Plugins are part of the workspace, not an afterthought

PI-Desktop keeps the Core focused.

**Your actual workflow is assembled through extensions.**

<table>
<tr>

<td width="33%" valign="top">

### Agent

Extend what the agent can do

**Agent Tools**
**Skills**
**Completion**
**pi Extensions**

</td>

<td width="33%" valign="top">

### Workspace

Extend the desktop itself

**Commands**
**Panels**
**Work Panel Views**
**Floating Widgets**
**Themes**

</td>

<td width="33%" valign="top">

### Platform

Extend the runtime

**MCP Servers**
**Resident Services**
**Plugin Message Bus**

</td>

</tr>
</table>

A plugin does not have to be “just another tool.”

It can be an entire product:

```text
Voice Agent
├── Floating Widget
├── Speech Service
├── Agent Tool
└── Commands

GitHub Workspace
├── Work Panel
├── MCP Server
├── Agent Tools
└── Background Service

Session Analytics
├── Dashboard
├── Commands
└── Workspace View
```

### What can a plugin add?

| Capability          | What it enables                                                |
| ------------------- | -------------------------------------------------------------- |
| **Command**         | Add actions to the global command system                       |
| **Panel**           | Open a standalone plugin interface                             |
| **Floating Widget** | Build voice orbs, status lights, timers, and other floating UI |
| **Work Panel View** | Add new views to the right-side workspace                      |
| **Agent Tool**      | Register tools callable by the agent                           |
| **Completion**      | Use the models already configured by the user                  |
| **Skill**           | Add reusable agent capabilities and workflows                  |
| **Theme**           | Customize workspace appearance                                 |
| **MCP Server**      | Connect local or remote MCP servers                            |
| **Service**         | Run persistent background work                                 |
| **Message Bus**     | Let plugins communicate with each other                        |

Plugins can be distributed as `.piplug` packages or installed through the marketplace.

<div align="center">

### [Build your first plugin →](docs/plugin-development.md)

</div>

---

## One foundation, many workflows

```text
                         PI-Desktop
                             │
          ┌──────────────────┼──────────────────┐
          │                  │                  │
        Agent            Workspace           Platform
          │                  │                  │
     Agent Tools           Panels              MCP
       Skills             Widgets            Services
     Subagents             Views            Message Bus
   pi Extensions          Themes
          │                  │                  │
          └──────────────────┼──────────────────┘
                             │
                       Your Workflow
```

PI-Desktop can simply be your coding agent.

Or you can turn it into:

**AI Development Workspace · Voice Agent · DevOps Console · GitHub Workspace · Data Assistant · Multi-Agent Control Center · Automation Platform**

> **The Core provides the foundation. Plugins decide what your workspace becomes.**

---

## Built-in modes

<table>
<tr>

<td width="25%" valign="top">

### Agent

**Give it a task. Let it work.**

Read code, edit files, run commands, test, and iterate.

Best for day-to-day development.

</td>

<td width="25%" valign="top">

### PTC

**Batch tool calls in a script.**

The agent can filter many files in a sandbox and return only the results you need. Each call keeps its permission checks.

[Try `/ptc-mode`](docs/guide/ptc.md)

</td>

<td width="25%" valign="top">

### Plan

**Review the approach before execution.**

The agent studies the project first and produces an implementation plan.

Best for refactors and high-risk changes.

</td>

<td width="25%" valign="top">

### Goal

**Define the outcome. Let the agent choose the path.**

Send an objective. The agent works in stages and reports evidence before finishing.

Best for complex and long-running tasks.

</td>

</tr>
</table>

Privileged operations still pass through PI-Desktop's permission layer.

---

## When one agent is not enough

Complex work should not be forced into one context window.

PI-Desktop provides two levels of delegation.

### Subagents

Delegate independent work to background agents:

**Code exploration · Implementation · Test analysis · Research · Review**

Each Subagent gets its own context and reports the result back to the parent agent.

### Session Orchestrator

For longer-lived work, delegate to full Worker Sessions.

```text
Main Session
│
├── Worker A
│   └── Frontend
│
├── Worker B
│   └── Backend
│
├── Worker C
│   └── Tests
│
└── Worker D
    └── Review
```

Workers are full PI-Desktop sessions:

**Independent context · Independent execution · Directly inspectable · Reusable · Full transcript**

<table>
<tr>

<td width="50%">

<img src="docs/public/readme/session-orchestrator-overview.webp" alt="Session Orchestrator" />

<p align="center"><sub>Coordinate multiple Worker Sessions from one parent Session</sub></p>

</td>

<td width="50%">

<img src="docs/public/readme/session-orchestrator-worker.webp" alt="Worker Session" />

<p align="center"><sub>Each Worker remains a full, inspectable Session</sub></p>

</td>

</tr>
</table>

<div align="center">

**Move from “one agent helps me code” to “multiple agents divide and complete the work.”**

</div>

---

## Built for work that lasts

PI-Desktop is organized around:

<div align="center">

### Project → Session → Agent → Work

</div>

—not around disposable chat threads.

You can:

* Manage multiple projects and sessions
* Pin, archive, branch, and search sessions
* Queue prompts while an agent is already running
* Reference project files with `@`
* Use slash commands
* Review diffs
* Inspect command output
* Work with the right-side Work Panel
* Keep streaming checkpoints
* Recover interrupted work whenever possible

**A Session can continue across multiple app launches.**

---

## Continue from your phone

Leave PI-Desktop running and pick up the same work from a phone, tablet, or another computer's browser on the same network.

* Turn on **Settings → System → LAN WebUI** — it is off by default
* Pair a browser by scanning a QR code or entering a one-time 6-digit code
* Browse, search, and organize projects and sessions
* Start a new session, send messages with files or images, queue prompts, or stop generation
* Use **Attach files** in the composer; up to 5 files, 10 MiB each and 20 MiB per message
* Switch the model for the next turn and answer the agent's ordinary questions
* Remove a paired device or turn the service off at any time

[PTC sessions](docs/guide/ptc.md) are **read-only on the LAN WebUI**. Use Desktop to send messages, approve tools or switch models.

For interactive Agent sessions, paired browsers follow the Desktop session's permission mode. Auto runs tools under the same policy as Desktop. When approval is required, a paired browser can choose **Allow once** or **Deny** for Bash, Write, and Edit in work it started. Turn this off per device under **Settings → System → LAN WebUI → Devices**. Plan / Goal approvals stay on Desktop. Using the WebUI keeps the current Desktop project and session open.

> **Trusted networks only.** LAN WebUI uses plain HTTP. Do not expose it to the internet through a reverse proxy or port forwarding. PI-Desktop never opens router ports or sets up a tunnel.

**Away from home?** Connect both devices to the same private VPN. In **Settings → System → LAN WebUI**, select the computer's VPN IPv4 address before enabling the service. Open the exact URL shown, including `http://` and the port. Turning the service off to change networks signs out all devices; pair them again afterward.

`FORBIDDEN_ORIGIN` means the request's `Host` or browser `Origin` did not match that address. A proxy domain can fail when opening the page or only when pairing. Use the displayed URL directly rather than rewriting these headers.

### Public access through an HTTPS reverse proxy

1. Under **Settings → System → Public WebUI**, turn on **Allow public access** and set a unique password of at least 15 characters. This is off by default and does not require LAN WebUI.
2. On the **same computer**, point a dedicated HTTPS site at the displayed loopback upstream, not the LAN port. Use a trusted certificate for your domain or IP. No address registration is needed, including when the address changes.
3. Open your own HTTPS URL and sign in with the password, not a pairing code. Changing the address requires a fresh sign-in. PI-Desktop does not provide a domain, certificate or tunnel.

Example Nginx `location` inside an **HTTPS-only** server, using the default upstream. Preserve the original `Origin` and `Host` (including any port), overwrite the forwarded scheme at the TLS proxy, and append the real client address to `X-Forwarded-For`:

```nginx
location / {
    proxy_pass http://127.0.0.1:37181;
    proxy_http_version 1.1;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_buffering off;
    proxy_cache off;
    proxy_read_timeout 90s;
    client_max_body_size 21m;
}
```

The listener allows five wrong passwords per client address in a rolling minute and answers `LOGIN_LIMIT` (429) for that address only; a correct login clears it. It reads only the rightmost valid `X-Forwarded-For` entry, which the proxy appends. If the header is missing or unusable, every request falls back to the loopback address and shares one bucket, so a blocked client would delay the others. The count lives in memory, is bounded, and is cleared by a restart or password change.

**Treat the password as access to your computer.** It grants access to local projects and chats, including temporary chats, and tasks run under Desktop permissions. Browser tool approvals start off; this does not disable Auto. Limit sign-in attempts at your proxy too and never log credentials. Public sessions expire after 12 hours or on Desktop restart. Rotate the password to sign everyone out and prevent reuse; removing a device alone does not change the password. Turning public access off removes the password. Also remove the proxy route when no longer needed.

---

## See what the agent is doing

<table>
<tr>

<td width="50%">

<img src="docs/public/readme/chat_en.webp" alt="PI-Desktop Session" />

<p align="center"><sub>Persistent Sessions instead of disposable chats</sub></p>

</td>

<td width="50%">

<img src="docs/public/readme/model_en.webp" alt="PI-Desktop Model" />

<p align="center"><sub>Switch models and reasoning levels inside the Session</sub></p>

</td>

</tr>

<tr>

<td width="50%">

<img src="docs/public/readme/plugins_en.webp" alt="PI-Desktop Plugins" />

<p align="center"><sub>A plugin marketplace that extends both the agent and the desktop</sub></p>

</td>

<td width="50%">

<img src="docs/public/readme/addmodel_en.webp" alt="PI-Desktop Providers" />

<p align="center"><sub>Connect your own provider, gateway, or local model</sub></p>

</td>

</tr>
</table>

<div align="center">

**[Explore more screenshots →](docs/guide/screenshots.md)**

</div>

---

## Swap the model, keep the workflow

PI-Desktop does not tie your workflow to a single model vendor.

Use:

**OpenAI · Anthropic · OpenAI-Compatible APIs · Custom Gateways · Ollama · LM Studio · Local Models**

Configure each model independently:

**Provider · Model ID · Context Window · Output Limit · Reasoning / Thinking · Temperature · OAuth · API Key · Endpoint**

Different Sessions can use different models.

The same Session can switch models at any time.

```text
Planning     → Model A
Coding       → Model B
Review       → Model C
Private Task → Local Model
```

> **The model is a replaceable component of the workflow — not the workflow itself.**

---

## Already using another coding agent?

Keep your existing work.

PI-Desktop can import local sessions from:

**Claude Code · Codex · OpenCode · Pi**

---

## Local-first

PI-Desktop does not require you to move your development environment into our cloud.

| Data                 | Default behavior                          |
| -------------------- | ----------------------------------------- |
| Projects             | Local                                     |
| Sessions             | Local                                     |
| Settings             | Local                                     |
| Logs                 | Local                                     |
| API credentials      | OS Keychain                               |
| PI-Desktop telemetry | None                                      |
| Model requests       | Sent directly to your configured provider |

**No mandatory PI-Desktop account.**

**No mandatory PI-Desktop relay.**

When using a remote model, the context required for the request is sent directly to that provider.

---

## You control the permissions

Agents can read files, edit code, run commands, call tools, use extensions, and delegate work.

Privileged operations still pass through the permission layer:

```text
Agent
  ↓
Tool Request
  ↓
Permission Layer
  ↓
Allow / Ask / Deny
  ↓
Execution
```

**You decide how much autonomy each Session gets.**

---

## Get started

<table>
<tr>

<td width="25%" valign="top">

### 01

**Download**

Install PI-Desktop

</td>

<td width="25%" valign="top">

### 02

**Connect a model**

Configure a Provider

</td>

<td width="25%" valign="top">

### 03

**Open a project**

Choose a local repository

</td>

<td width="25%" valign="top">

### 04

**Start working**

Agent / PTC / Plan / Goal

</td>

</tr>
</table>

<div align="center">

### [Download PI-Desktop →](https://github.com/vastsa/PI-Desktop/releases/latest)

**macOS · Windows · Linux**

</div>

### Packages

| Platform | Architecture  | Package                                 |
| -------- | ------------- | --------------------------------------- |
| macOS    | Apple Silicon | `.dmg` / `.zip`                         |
| Windows  | x64           | Installer / `.zip`                      |
| Linux    | x64 / ARM64   | `.AppImage` / `.deb` / `.rpm` / `.asar` |

macOS releases are signed with a Developer ID certificate and notarized by Apple.

<details>
<summary><strong>Linux Compatibility</strong></summary>

<br />

Linux packages require **glibc 2.35+**.

Common supported distributions include:

* Ubuntu 22.04+
* Debian 12+
* Fedora 36+

Check your current version with:

```bash
ldd --version
```

</details>

---

## Built on Pi

PI-Desktop is built on the [pi](https://github.com/badlogic/pi-mono) ecosystem.

The Agent Runtime uses:

* `pi-ai`
* `pi-agent-core`
* `pi-coding-agent`

> **Pi provides the Agent Engine. PI-Desktop builds the persistent desktop workspace, sessions, permissions, plugins, and agent orchestration around it.**

---

## For Developers

PI-Desktop can also serve as a host platform for building agent products.

You can build:

**Plugins · MCP Servers · Skills · Agent Tools · pi Extensions · Themes · Panels · Floating Widgets · Background Services**

### Plugin quick start

Built-in templates include:

* `panel-basic`
* `agent-tool-basic`
* `skill-pack`
* `full-demo`

Plugins can be created and loaded directly as Development Plugins.

**[Plugin Development Guide →](docs/plugin-development.md)**

### Run from source

<details>
<summary><strong>Development Setup</strong></summary>

<br />

#### Requirements

* Node.js `>=22.19`
* pnpm `>=10`
* Stable Rust Toolchain

#### Start

```bash
git clone https://github.com/vastsa/PI-Desktop.git
cd PI-Desktop

pnpm install

cargo build -p host-core
pnpm build:js

pnpm dev
```

#### Validate

```bash
pnpm typecheck
pnpm lint
pnpm test
```

</details>

### Documentation

[Documentation](https://pi-docs.aiuo.net/) ·
[Architecture](docs/spec/02-architecture/01-architecture.md) ·
[Specification](docs/spec/README.md) ·
[Plugin Development](docs/plugin-development.md) ·
[E2E Test Plan](docs/spec/06-delivery/04-e2e-test-plan.md) ·
[Release Runbook](docs/spec/06-delivery/06-release-runbook.md) ·
[AGENTS.md](AGENTS.md)

---

## Contributing

Contributions are welcome:

**Issues · Pull Requests · Plugins · Skills · MCP Integrations · Documentation · Translations**

For standalone capabilities, consider one question first:

> **Would this be better as a Plugin?**

Keep the Core focused. Let the ecosystem grow.

**[Report an Issue](https://github.com/vastsa/PI-Desktop/issues/new/choose)** ·
[Open Issues](https://github.com/vastsa/PI-Desktop/issues) ·
[Build a Plugin](docs/plugin-development.md)

---

## Project Trend

<div align="center">

<a href="https://trendshift.io/repositories/178787?utm_source=repository-badge&amp;utm_medium=badge&amp;utm_campaign=badge-repository-178787">
<img src="https://trendshift.io/api/badge/repositories/178787" alt="PI-Desktop on Trendshift" width="230" height="51" />
</a>

</div>

---

## Friends

[Linux.Do](https://linux.do/) — A new ideal community

---

## Model Acknowledgements

> **Not by a lone genius, but by a token-powered construction crew.**

PI-Desktop has been built with the help of models from multiple providers.

More than **27 billion tokens** have been used across development, refactoring, review, design, and debugging.

Thanks to every human contributor — and every model that helped us build it.

---

## License

PI-Desktop is licensed under the **GNU Lesser General Public License v3.0**.

See [LICENSE](LICENSE) for details.

---

<div align="center">

<img src="docs/public/readme/logo.png" alt="PI-Desktop" width="72" />

## PI-Desktop

### Build your own Agent workspace.

**Your models · Your agents · Your plugins · Your workspace**

<br />

**[Download](https://github.com/vastsa/PI-Desktop/releases/latest)** ·
[Documentation](https://pi-docs.aiuo.net/) ·
[Build a Plugin](docs/plugin-development.md)

<br /><br />

<sub>Local-first · Model-agnostic · Plugin-powered</sub>

</div>

## MiniSkydive / Freefall

桌面版在「设置 → MiniSkydive / Freefall」分别选择引擎、视觉模型和语音识别，点击保存。可选主应用已连接的兼容视觉模型、VOS 主机的 V-Scheduler 模型（含 auto），也可手动填写各自的接口、模型和密钥。截图会发往选定模型。账号失效或主机离线时请重新登录或连接，再重新加载列表。已关联模型不会改用手动备用地址。启动时主窗口保持可见。此设置不增加公共控制 API。

On desktop, open Settings → MiniSkydive / Freefall, select each engine, choose vision and speech models, then save. Use compatible connected app models, V-Scheduler models from a VOS host (including auto), or a separate manual endpoint, model and key per engine. Screenshots go to the selected model. Sign in or reconnect and reload if unavailable. Linked models never switch to a manual fallback. The main window stays visible. This setting adds no public control API.

Mac 版首次从仅支持 DMG 的旧版升级仍需手动安装。之后请从「应用程序」运行，选择「检查更新 → 更新并重启」。请先保存工作。签名清单和 ZIP 校验通过后应用会退出并重新打开。更新失败时会提示重试。Windows 继续使用安装程序。

Install once from the DMG if your old build only opens installers. On subsequent macOS updates, run from Applications, save your work, choose Check for updates and select Update and restart. After signature and ZIP verification the app quits and reopens. Retry if the update fails. Windows keeps the installer flow.



Open **Settings → ViviPI → MiniSkydive / Freefall** on the desktop. Existing profiles keep MiniSkydive.
Choose an engine and a vision model from a configured OpenAI-compatible provider or a signed-in
VOS host with a V-Scheduler vision deployment. For manual setup, enter a base URL, model and
key. Both use POST `<base_url>/chat/completions` with image input. Freefall requires streaming.
Select local speech recognition or a V-Scheduler transcription model. Confirm the model that receives screen images before starting live control.
Stop before switching engines. macOS requires Screen Recording and
both Accessibility and Input Monitoring for live control with either engine. Enable microphone access for
voice and restart after changing permissions. On Windows allow desktop microphone access and
keep target apps at the same privilege level. Use Stop or close the console to end control.

In Permissions, select Microphone to request access on macOS before using voice.
The floating toolbar keeps the main app in the Dock. Freefall pauses on pointer motion,
rechecks the screen after 1.5 seconds of inactivity, and stops on clicks, dragging,
scrolling or key presses. On macOS it can open installed apps by name, standard home
folders and HTTPS links. These controls do not change the public API.
Freefall uses its own planner, safety gate and OS input backend on the current desktop.
Actions that need confirmation proceed only when supported and approved. External WebSocket sessions, Android,
fallback vision endpoints and persistent memory are MiniSkydive options. Main controls follow
the app language. Technical descriptions use Chinese or English. Existing model APIs are unchanged.
No public desktop-control endpoint is exposed. If a model is missing, check its image input
and Chat Completions support, refresh the provider connection and reload the list.

## 桌面邮箱

从侧栏打开邮箱后，邮件显示在主窗口右侧。点击「返回聊天」或选择会话即可切回，未发送的内容会保留在当前邮箱页面。阿里企业邮按进入文件夹的顺序从新到旧分批加载，每批 16 封。打开 VOS 主机或 MiniSkydive / Freefall 时，左侧会高亮当前项。点击「返回」回到上一项，点击右上角 × 关闭设置。启动时本地请求会等待后台握手完成。以上调整不改变 API。

邮箱使用 CitrusMail。首次使用请重新登录，旧客户端的本地账户和草稿不会自动迁移。在邮箱账户设置中填写服务商提供的 CalDAV 和 CardDAV 地址，即可在聊天中管理日程和联系人。没有对应服务时，不能同步服务商的日历或通讯录。

在「邮箱 → 统一收件箱 · 日历与联系人 → 账户与来源」中选择「连接 Outlook 邮箱」收发邮件，再选择「连接微软日历与联系人」并使用同一账号授权。每次只在微软页面输入当前窗口生成的代码。企业策略可能限制设备登录或 SMTP。Google 登录仅限桌面版，需预先配置 OAuth 客户端，测试期间仅限受邀账号。使用 iCloud 或其他 DAV 服务时，分别填写服务商的 HTTPS 地址和应用专用密码。断开独立来源会移除本地连接，远端记录会保留。

统一收件箱按时间合并已连接账号。搜索只查已缓存的摘要和打开过的正文，离线结果可能过期。切换到「联系人」可导出当前来源的 vCard，导入仅写入本地通讯录。查看日历时，重叠提示只比较当前来源和时间段。AI 提取会在确认后把所选邮件交给邮箱中配置的模型，保存前请检查建议。可在对话中要求助手「列出今天的日程和未完成待办，找出与会议邮件冲突的时段」。操作前核对来源，版本过期时刷新后重新检查。

打开已启用的计划任务，选择「导入邮箱日历」，核对邮箱、日历和时间后确认。仅写入任务名称和下次执行时间，时长 30 分钟。同一任务再次导入同一日历会更新该日程。改动及停用任务后不会自动同步或删除日程。

报销时可以提供自己的 XLSX 表格，未指定时使用 ictrek 模板。不同版式先核对工作表和填入位置。打包后没有收件人时会询问一次，之后沿用本账户保存的报销邮箱。说「这次发给…」仅覆盖本次，说「以后报销改发给…」更新默认地址。发送前仍须确认发件账户和邮件内容。

Supply an XLSX expense form or use the bundled ictrek template. Review cell locations for custom layouts. After packaging, the first recipient is remembered for this account. A one-off address leaves the saved recipient unchanged. Ask to change the default explicitly. Confirm the sender and message before sending.

打开邮箱时，侧栏只选中「邮箱」。返回后恢复原页面，也可以直接选择其他页面。此导航操作不改变公开 API。

点击左侧「邮箱」打开 Vivi Mail，添加账户后即可收信、搜索、撰写和管理文件夹。界面跟随主应用语言（中文或英文）。切换语言时，自建文件夹保留原名。使用 ictrek.com 完整邮箱地址时自动选择阿里企业邮，IMAP 用 imap.qiye.aliyun.com 的 993 端口，SMTP 用 smtp.qiye.aliyun.com 的 465 端口，均启用 TLS。登录失败时检查客户端访问权限与授权码。只在邮箱窗口输入密码或授权码。

准备发信时若提示配置，请点击「添加邮箱账户」或「检查账户」，在邮箱中补齐地址、登录名和授权码，再回到聊天继续。每次发送都需要手动选择发件邮箱，即使只配置了一个账户。

在聊天里说「找今天的报价邮件并起草回复，先别发送」。邮箱显示逐段更新的草稿，发送前请核对发件人、收件人、抄送和正文。桌面 openmail 技能使用本机带令牌的 POST /openmail 接口。提交 JSON，例如 `{"action":"help"}` 列出操作，`{"action":"accounts:list"}` 列出账户。args 是按顺序传递的参数数组。draft:update 返回临时 draftId，draft:send 和 draft:discard 需要最新编号。预览不会自动保存到服务器。发送结果不明时请先检查已发送邮件。

## Desktop mail

Mail opens to the right of the sidebar. Select Back to chat or a conversation to return without unloading the mail page. Alibaba Mail loads 16 messages at a time in descending folder arrival order. Settings highlights VOS hosts or MiniSkydive / Freefall as you switch. Use Back for the previous section or × to close Settings. Local requests wait for the startup handshake. The API is unchanged.

Mail uses CitrusMail. Custom folder names stay unchanged when you switch languages. Sign in again after switching clients. Local accounts and drafts from the old client are not migrated. Configure the provider’s CalDAV and CardDAV addresses in account settings to manage events and contacts from chat. These features require provider support.

Open Mail → Unified inbox · Calendar & contacts → Accounts & sources. Connect Outlook mailbox for mail, then connect Microsoft calendars and contacts with the same account. Enter only codes generated by this window on Microsoft's sign-in page. Organization policies may block device sign-in or SMTP. Google sign-in is desktop only, requires an OAuth client and is limited to invited testers during testing. For iCloud and other DAV services, enter the provider's HTTPS endpoints and app password. Disconnecting an independent source keeps remote records.

The unified inbox sorts connected mailboxes by date. Search covers cached summaries and previously opened bodies. Offline results can be stale. Contacts exports the current source as vCard and imports into local contacts only. Calendar highlights overlaps within the selected source and date range. Confirm before sending the selected message to the AI provider in Mail settings and review suggestions before saving. Ask the agent to compare today's meetings and unfinished tasks with invitations. Verify the source before approving. Reload stale records before editing.

On an enabled scheduled task, choose Add to mail calendar and confirm the mailbox, calendar and time. Only the title and next run are imported as a 30-minute event. Repeating the import into the same calendar updates that event. Editing or disabling a task does not automatically update or delete calendar entries.

While Mail is open, only Mail is selected in primary navigation. Go back to restore the previous page or select another destination. Public APIs are unchanged.

Open Mail in the left sidebar to add accounts, read, search, compose and organize messages in Vivi Mail. The interface follows the host language (Chinese or English). Full ictrek.com addresses select Alibaba enterprise mail over TLS using imap.qiye.aliyun.com on 993 and smtp.qiye.aliyun.com on 465. If sign-in fails, check client access and your app password. Enter credentials only in Mail.

If prompted, choose Add account or Check account, complete the email, login and app password in Mail and resume in chat. Explicitly select a sender at every send confirmation, even with one account.

Ask in chat, “Find today’s quotes and draft a reply without sending.” Watch the preview update paragraph by paragraph. Check the sender, recipients, Cc and body before approving delivery. The desktop openmail skill uses bearer-authenticated loopback POST /openmail with JSON. Use `{"action":"help"}` for operations or `{"action":"accounts:list"}` for accounts. Supply ordered arguments in args. Use the latest temporary draftId from draft:update for draft:send or draft:discard. Previews do not sync to server drafts. Check Sent before retrying an uncertain delivery.

### Desktop controls and reimbursement mail

In Settings → VOS hosts, search for a host, expand its apps or models, or use the actions menu to edit the connection. Add a host with the HTTPS address and VOS login. SSH and custom certificates are optional. In MiniSkydive / Freefall, select the engine and model, check permissions and start. Advanced settings include manual endpoints. These desktop layout changes leave the control APIs unchanged.

Ask the agent to prepare a reimbursement email. After reviewing the report, confirm export with originals. The agent uses the latest verified ZIP (up to 16 MiB), drafts the subject and body and lists the enclosed files. In Mail, expand the workbook or receipt to check it. Download the original for unsupported formats. Changes require a new export. Configure the account in Mail, check the recipient and select and confirm the sender separately. Use contacts:search for recipients and settings:get for preferences.

For the openmail skill, pipe reimbursement.py mail --app ID --to finance@example.com --lang en --payload into its authenticated command. Omit --payload to inspect the summary. The draft:update argument accepts archive {name, base64} and returns a draftId. Pass that ID with revised text to retain the archive. A stale draft or unreadable ZIP returns invalid_draft or invalid_archive. Only draft:send after explicit approval can deliver the prepared draft.

## VOS hosts in the desktop sidebar

Expand **VOS hosts → Manage hosts**. On a network that allows LocalSend multicast (UDP 53317), choose **Add** beside the device you want. Verify the address and certificate, enter your VOS credentials and save. Configure SSH separately with your account and a password or private key if needed. Hosts you skip stay unconfigured. If multicast is blocked, enter the address manually.

Select a saved host to sign in automatically. To switch accounts, choose **Manage hosts → Edit**, enter the new username and password and save. After verification, open sidebar pages for that host reload under the new account. Failed verification keeps the previous account. If you see the login page, check your saved credentials and reopen the host. Use **Back to chat** to return. After a LAN address change, the client checks the saved HTTPS certificate before reconnecting. On a private IPv4 network, the client accepts renewed certificates signed by the verified VOS device root for the target address. If the root changes, edit the saved host, re-enter the password, save and verify the new SHA-256 fingerprint with your administrator before connecting. Cancel if it differs. These desktop controls do not change the public API.

## 从桌面端侧边栏访问 VOS

展开「VOS 主机」，进入「管理主机」。在允许 LocalSend 组播（UDP 53317）的局域网中，点击目标设备旁的「添加」，核对地址和证书，填写 VOS 登录信息后保存。需要 SSH 时可以另行指定账号和密码或私钥。未选中的设备不会添加。网络不支持组播时，可手动输入地址。

点击已保存的主机即可自动登录。要切换账号，请进入「管理主机」，点击「编辑」，填写新用户名和密码并保存。验证成功后，该主机已打开的侧栏网页会切换到新账号。验证失败时保留原账号。若出现登录页，请检查保存的凭据并重新打开主机。点击「返回聊天」回到会话。局域网地址变化后，客户端会核对已保存的 HTTPS 证书再重连。在 IPv4 局域网内，客户端自动接受由已验证的 VOS 设备根证书签发且地址匹配的新证书。若根证书变更，请编辑已保存的主机，重新输入密码并保存，向管理员核对新 SHA-256 指纹后再信任并连接。指纹不符请取消。此功能仅适用于桌面端，公开 API 保持不变。

### VAI build notifications

GitHub Actions reports new VAI product builds to the VAI Feishu group using repository secrets `FEISHU_APP_ID`, `FEISHU_APP_SECRET` and `VAI_FEISHU_CHAT_ID`. Failures include job and step details when available, plus a link to the run. VOS store publication is reported separately by vos-publisher.

### Vivi 桌面控制条 · Vivi desktop toolbar

在「设置 → MiniSkydive / Freefall」为各引擎选择模型并启动。首次使用按系统提示授权。账号、接口、模型和密钥在主应用修改，停止后再启动生效。点麦克风切换语音，输入文字按回车发送。控制条和设置里的停止键都结束控制，等待显示「未启动」后再启动。Esc 用于中断当前任务。

- Mac 上，MiniSkydive 的画笔打开标注工具，更多菜单提供任务历史和设置。从历史中可重新执行任务。Freefall 的工具按钮打开命令与共享面板，可按住指定快捷键说话，在设置中选择共享应用和控制模式。授予实控权限前请核对目标。
- Windows 上，点画笔展开标注，点预览查看画面和记录。MiniSkydive 的设备设置可调整虚拟光标与画质。Freefall 支持实控、演练、引导和后台操作。后台操作须指定运行中的应用名（如 notepad），确认共享范围后执行。仅限桌面端，公开 API 不变。

Choose models per engine under Settings → MiniSkydive / Freefall and start. Grant permissions when prompted. Change accounts, endpoints, models and keys in the host settings, then stop and restart control. Toggle the microphone for speech or type and press Enter. Stop in either view ends control. Wait for Stopped before restarting. Esc interrupts the current task.

- On Mac, MiniSkydive opens drawing tools from the pen and provides task history, replay and settings through More. Freefall opens its command and sharing panel from Controls. Hold the configured talk shortcut for speech. Review the target app and control mode before granting live access.
- On Windows, open the pen for annotations or Preview for the screen and activity. MiniSkydive device settings include virtual cursor and image quality. Freefall supports Live control, Dry run, Guide and Background. For Background, enter the name of a running app such as notepad and confirm the sharing scope. Desktop only. The public API is unchanged.

## ViviBot

Select a signed-in VOS host and open **Host apps → Discover actions**. Ask for an operation such as “List Image Studio templates”. Availability depends on account permissions and the app’s published interface. Check the target and parameters before approving a change.

Select **ViviBot** in the sidebar to chat in the main pane. Choose the host to use its configured agent, OpenBot for its service, or Token Mesh for direct chat. In Token Mesh settings sign in with Console to create a key or import an existing key, load chat models, select one and save. Calls may incur charges. For shared NAS access, pair the device with ViviBot on VOS and choose its configured connection. Quoting the current conversation inserts rendered text into the draft. Review it before sending. This integration adds no public host API.

### ViviBot · OpenBot

In ViviBot, open Connectors. Search for an app, connect it and verify consent after sign-in. Use Bots to pin or unpin a bot, Needs you to inspect a pending request, and Artifacts to preview content as text. Check the tool, account, target and scope before confirming. Always allow saves a rule. These actions require an authorized OpenBot connection. Local VOS chats do not.

在 ViviBot 中打开「连接器」，搜索应用并连接，登录后返回验证。进入「机器人」置顶或取消置顶，在「待审批」查看请求，在「成果」预览文本。确认前核对工具、账号、目标和授权范围。「始终允许」会保存规则。这些操作需要已授权的 OpenBot 连接，本地 VOS 对话无需绑定。

Without a NAS, choose OpenBot in ViviBot settings. Enter the service URL, organization ID and a key created under OpenBot Settings → API keys. Select **Load OpenBot conversations**, pick a conversation and save. Saving replaces local chat history. Console opens the separate list of linked devices. Messages are never automatically rerouted.

没有 NAS 时，在 ViviBot 中选择 OpenBot，填写服务地址、组织 ID 和 OpenBot 设置里创建的 API Key。点击「加载 OpenBot 对话」，选择对话后保存。保存会替换本地对话记录。Console 入口单独查看绑定设备，消息不会自动转发。

ViviBot 设置 → Console 可自愿登记本机、刷新同账号设备及退出解绑，依赖 Console 设备接口。OpenBot 可单独刷新本人在当前组织连接的服务，标记已撤销项，不导出邮箱凭据。

In ViviBot settings, use Console to register this computer, refresh devices or sign out and unregister. This requires the Console directory API. OpenBot independently lists personal service connections and revocations for the selected organization without exporting mailbox credentials.

Open ViviBot in the sidebar. Choose **Run on**, then **Model**. A saved NAS account lists its V-Scheduler chat models and configured ViviBot services. Use **Manage hosts** for VOS username and password sign-in. **Connectors** manages personal grants for the desktop OpenBot organization. Return after consent to verify access. For local tasks, select App default or a model offered by the host.

### ViviBot · OpenBot

In the ViviBot sidebar, select OpenBot and open connection settings. Load conversations, search loaded names, or load more pages. Pinned conversations appear first. Leave the key blank to reuse the saved credential for the same server and organization only. The sidebar helpers come from CopilotKit/OpenBot via [ViviBot](https://github.com/ictrektech/ViviBot/tree/main/upstream/openbot).

在侧栏进入 ViviBot，选择 OpenBot 并打开连接设置。加载对话后可按名称搜索，置顶优先，还可以继续加载。仅同一服务器和组织可留空复用已保存的密钥。

### Desktop control safeguards

Open MiniSkydive / Freefall settings, select an engine, check the model and speech destinations, and confirm launch. On Mac, open the floating bar’s More menu. Read Selection adds focused accessibility text to the draft. Recognize Window Text uses local OCR on macOS 14 or later and requires one visible normal window of the front app. Review the first 4,000 characters before sending. These commands need Accessibility, OCR also needs Screen Recording. They are disabled while listening. Use only on non-sensitive windows. The engine's ordinary screen sharing is independent.

Stop on App Switch and Stop on Manual Input are optional for this control session. The former stops the helper on an application change. The latter requires Input Monitoring and reacts to detected physical key presses, mouse clicks and scrolling outside the helper. They cannot undo an action already dispatched and do not restrict capture to one app. Session Activity shows recent safeguard and import notices without captured content. The square Stop button ends control. The Freefall live voice command uses the engine’s existing provider consent and availability checks. No new desktop control endpoint is exposed.

### ViviBot workspace · 工作区

在 ViviBot 左侧切换对话、服务、应用、云电脑和设备。可独立建立会话的连接支持新建、搜索和恢复对话。未发送的草稿按会话分开。固定绑定的 NAS 对话沿用远端历史。回答支持 Markdown 排版。

Use the ViviBot sidebar to switch between chats, services, apps, cloud computers and devices. Search and resume chats where separate sessions are supported. Each chat has its own draft. Fixed NAS conversations follow remote history. Answers render Markdown.

## ViviBot connectors

On desktop, use + Gmail or + Outlook to sign in. Successful sign-in adds the mailbox to sidebar Mail. Gmail requires the Google desktop OAuth client in ~/.config/viviagent/google-desktop.json or an app password through Mail. VOS has no Mail sidebar.

Open ViviBot → Apps → Connectors. For a direct connection select a service, enter an account label and a service access token with read permission, then verify and add. Preview shows recent repository or file names, mail labels or folders, calendar names, channels, teams, page links, assigned issues or companies. Choose Insert into draft to review what will be sent. For remote tools, search MCP Registry or enter a trusted HTTPS Streamable HTTP URL. Only enter a Bearer token for the intended server. Preview lists tools. Review the schema, enter a JSON object and confirm the exact server, tool and arguments. A call can change data or incur fees. Check the service before retrying a timeout.

Sync connection to Console shares the label, provider and MCP address where applicable. Never include secrets in labels or URLs. Other devices need a working Console connections service and a short-lived grant or fresh authorization. Disconnect separately on the device and in Console. Revoke provider access at the provider. Direct connections work independently of OpenBot. In OpenBot, open All connectors to search the organization’s available directory and add an app with permission. An API key option there still uses the organization's integration provider.

### ViviBot local inbox
In ViviBot select ViviPI and ask “check my Gmail” or “check my Outlook”. Mail lists up to five recent headers followed by up to five additional unread headers per account locally, without a model or OpenBot. “看下我gmail邮件里有什么需要处理的吗” checks starred and unread messages. Each group appears as its query finishes. The headers remain in local chat history. Offline results are flagged instead of showing cached messages as new. For general chat, enable a provider and model in Settings and refresh the model list. No public API changes.

In desktop ViviBot → Apps → Connectors → Public tools, choose Microsoft Learn, DeepWiki, Context7, Cloudflare Docs or grep.app. Check the HTTPS address, verify, then preview tools and confirm your query. No OpenBot account or token is required. Only these exact public URLs can use synthetic proxy DNS without a token. Custom servers still require a public address. Removing a local connection stops further calls through it. The public API is unchanged.

### ViviBot · Streaming replies / 流式回复

ViviBot displays incoming answer text while a supported chat model is generating. Tool calls and reasoning can delay the first words. When a service provides only finished messages, ViviBot shows the final answer when available. Check the original conversation before resending interrupted work.

支持流式输出的模型会在 ViviBot 对话中逐段显示正文。思考或调用工具期间可能暂时没有正文。仅提供完整消息的服务会在生成结束后显示结果。连接中断时请先检查原会话，避免重复发送。

### ViviBot · Direct chat / 仅模型对话

On desktop, choose **Run on → Direct chat only**, select Token Mesh or OpenCode Zen under **Provider**, then open settings to load models with your API key. These providers also appear in the local model picker. Selecting one switches to a separate chat without local agent tools. Return to the local agent to resume its draft. The public API is unchanged.

在桌面版选择「运行位置 → 仅模型对话」，在「模型服务」中选择 Token Mesh 或 OpenCode Zen，然后打开设置，用自己的 API 密钥加载模型。也可从本机模型列表选择这两项。直连会打开独立对话，无法调用本机工具。切回本机助手可恢复原草稿。公开 API 没有变化。

在 ViviPI 中询问「看一下我gmail邮箱有什么新的东西」会先显示最近邮件，再补充未读邮件。问「看下我gmail邮件里有什么需要处理的吗」会先查星标，再查未读。每个邮箱每组最多五条，按查询完成顺序更新。邮件标题保留在本地会话中，不发送给模型。


### ViviBot · VOS

在桌面端选择「运行位置」中的具体 VOS 主机，或在 VOS 和 VAI 空间的 ViviBot 中选择 OpenChamber 或 V-Scheduler，点击「主机应用」。当前账号可直接查已安装应用、算力节点、调度任务、V-Office 文件、Image Studio 任务和结果、HybRAG 知识库。也可以在已连接的对话中输入「查看算力节点」或「这台 VOS 上安装了什么」。列表不交给模型整理。普通模型对话仍会附带主机信息。写入时选「新建文档」，核对主机、文件名和正文后点「确认创建」。仅新建 .md 或 .txt 文件，不覆盖同名文件。没有权限请检查当前主机账号。未确认保存时，请先查询文件，避免重复提交。 沿用各应用现有 VOS Bearer 接口，配对令牌不可用。列表显示最多 100 条，任务按服务默认页返回。正文最多 64000 字符，UTF-8 二进制传输，校验返回的名称和字节数。

On desktop, select a saved VOS host under Run on. In ViviBot on VOS or in VAI Space, choose OpenChamber or V-Scheduler. Open Host apps to check installed apps, compute nodes, scheduled tasks, V-Office files, Image Studio jobs and outputs, or HybRAG knowledge bases as the current user. In a connected chat, try “List compute nodes” or “What is installed on this VOS?”. Direct lists bypass model processing. Ordinary model conversations still include host context. Choose New document, review the host, filename and body, then Confirm creation. Only new .md or .txt files are allowed. Check the host account if access is denied. If the outcome is unknown, check Office files before retrying. Uses existing app APIs with the VOS user bearer, without paired device access. Up to 100 rows are shown. Tasks use the service default page. The UTF-8 binary body is limited to 64,000 characters. Name and byte count are checked against the response.

GET /v1000/app/list?page=0&page_size=100 · GET /api/com.ictrek.v-scheduler/scheduler/api/v1/{nodes,tasks} · GET /api/com.ictrek.v-office/api/v1/files · GET /api/com.ictrek.image-studio/api/v1/{jobs,outputs} · GET /app/com.ictrek.hybrag/api/v1/knowledge-bases · PUT /api/com.ictrek.v-office/api/v1/files/{name}?if-match-token=new
