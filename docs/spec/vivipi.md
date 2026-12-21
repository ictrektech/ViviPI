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

## IM forwarding

A desktop binding selects one VOS account, one enabled bot channel and one
writable local session. Keep the lease in main memory. Request approval before
submitting a /pi message and again before returning its answer. Match session
and root turn IDs, including early events. Never read unrelated history or
approve tools from IM. Only the VOS transport holds bot credentials. Removing
a host, changing credentials or losing the lease ends delivery. No HTTP
listener or LAN WebUI toggle is needed. See the IM guide in VOS hosts.

## Scheduler

Use the model catalog's qualified IDs and preserve the selected host.
GET voice, speaker and video status requests carry a percent-encoded model
in X-ViviPI-Model. Pass only the documented Auto controls, never arbitrary
authorization headers. Keep local-only routing and explicit predictions
capabilities intact and surface the resolved Auto model on the response.
