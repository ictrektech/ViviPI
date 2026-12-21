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

## Desktop IM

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
