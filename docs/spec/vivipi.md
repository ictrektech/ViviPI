# ViviPI desktop
Independent app identity, profile and GitHub update channel. Keep all upstream
agent modes available without VOS. Settings opens VOS Hosts and MiniSkydive.
Only desktop main owns the encrypted credentials, SSH sessions and loopback
bridge. A host's UUID scopes model IDs, app commands and deletion. Refresh
on login, removal and launch. Never substitute another host for a failed one.
Only expose generated skills in local sessions. Require confirmation for
repairs. MiniSkydive uses a pinned native worker per OS and receives selected
credentials only for local execution. External services use their own models.
Acceptance requires simultaneous hosts, offline startup, removal, model routing,
slash-menu app skills and native permission/worker checks on both platforms.

## Settings and selection

Use the renderer language for VOS, IM, MiniSkydive and update prompts.
Keep the full routing ID for model selection and search. Show the name or
alias above the complete path and wrap both without clipping capabilities.
VOS slash suggestions and inserted chips use the localized app and host
names. Disambiguate duplicate hosts only when necessary. Keep hashed
identifiers internal to invocation. Public API contracts are unchanged.

## Desktop IM

Show the platform list inline with existing settings. Selecting WeChat
requests a QR code and automatically polls until confirmation, expiry or
a verification challenge. Ignore old responses after navigation. Allow
creation of a local session without leaving setup. Never send stored
secrets to the renderer. Confirm disconnect before removing credentials.


Each channel binds one authorized sender and a writable local session.
The desktop connects directly to the provider. Persist credentials and
message checkpoints with Electron safeStorage. Use the workspace in process
without exposing a listener. Filter by sender, chat, session and root turn.
Never read unrelated history or approve tools from IM. On disable, forget
credentials and suppress pending replies. Network adapters and platform
validators are adapted from ViviChamber under the MIT license in vivi/im.
There is no runtime dependency on another app.

## Scheduler

Use the model catalog's qualified IDs and preserve the selected host.
GET voice, speaker and video status requests carry a percent-encoded model
in X-ViviPI-Model. Pass only the documented Auto controls, never arbitrary
authorization headers. Keep local-only routing and explicit predictions
capabilities intact and surface the resolved Auto model on the response.

## Desktop control

Settings → MiniSkydive / Freefall offers one active engine. Older settings use
MiniSkydive. A change requires stopping the previous session and confirming a
new launch. Both engines use the desktop language and host-resolved direct or
scheduler vision and speech models. Freefall only controls the current desktop.
Test unauthenticated access rejection, synthetic vision streaming, and live control
in the native workers on all three build targets.
