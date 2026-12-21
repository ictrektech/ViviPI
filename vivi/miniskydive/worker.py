"""Private desktop entry point. No public MiniSkydive management API."""
import asyncio
import dataclasses
import json
import os
import re
import socket
import sys
import threading

import uvicorn
from skydive_agent.config import AppConfig
from skydive_agent.api.server import create_app


def defaults():
    cfg = dataclasses.asdict(AppConfig())
    del cfg["server"]
    for group in cfg.values():
        for key in list(group):
            if "api_key" in key:
                del group[key]
    cfg["vad"]["backend"] = "auto"
    cfg["agent"].update(auto_capture_screen=True, allow_slow_bash=False)
    cfg["context"].update(persistent_desktop_memory=False, restore_recent_memory=False)
    cfg["llm"].update(base_url="", model="")
    return cfg


def configure(data):
    cfg = AppConfig()
    for section, fields in defaults().items():
        for name, default in fields.items():
            value = data[section][name]
            if type(value) is not type(default) and not (type(default) is float and type(value) is int):
                raise ValueError(name)
            setattr(getattr(cfg, section), name, value)
    cfg.llm.api_key_value = data["token"]
    cfg.llm.fallback_api_key_value = data["fallback"]
    cfg.asr.api_key_value = data["speech"]
    return cfg


locale = "en"


def set_locale(value):
    global locale
    if isinstance(value, str) and re.fullmatch(r"[a-z]{2,3}(-[A-Za-z]{2,4})?", value):
        locale = value.split("-")[0]


async def run():
    message = json.loads(sys.stdin.buffer.readline())
    from connection import external_console
    endpoint = message["config"].get("websocket")
    config = message["config"]
    engine = config.get("engine", "miniskydive")
    if engine not in ("freefall", "miniskydive") or (endpoint and engine != "miniskydive"):
        raise ValueError("Invalid engine")
    set_locale(config.get("locale") or ("zh" if config.get("zh") else "en"))
    if endpoint:
        cfg = AppConfig()
        cfg.agent.dry_run = message["config"]["agent"]["dry_run"]
        service = external_console(endpoint)
    else:
        cfg = configure(message["config"])
        if engine == "freefall":
            from freefall_engine import install
            install(cfg, lambda: locale)
        else:
            from skydive_agent.agent import runtime
            from skydive_agent.api import skydive_session

            class LocalizedRuntime(runtime.SkyDiveRuntime):
                async def _run_goal(self, *args, **kwargs):
                    self.memory.system_prompt = runtime.SHARED_SYSTEM_PROMPT + (
                        f"\nUse {locale} for user-facing replies. Keep command syntax unchanged.")
                    return await super()._run_goal(*args, **kwargs)

            skydive_session.SkyDiveRuntime = LocalizedRuntime
        service = create_app(cfg)
    from skydive_agent.api import server
    if message["config"].get("captions", True):
        server.CONSOLE_HTML = server.CONSOLE_HTML.replace('addLog("user", d.text);', 'showCaption(d.text); addLog("user", d.text);')
    else:
        server.CONSOLE_HTML = server.CONSOLE_HTML.replace("showCaption(d.text, 7000);", "")
    server.CONSOLE_HTML = server.CONSOLE_HTML.replace("micActive = false;\n    micBtn", """micActive = false;
    if (ws?.readyState === 1) ws.send(JSON.stringify({type:"live.stop", data:{}}));
    micBtn""")
    if cfg.agent.dry_run:
        server.CONSOLE_HTML = server.CONSOLE_HTML.replace('mode: "drive"', 'mode: "dry-run"')
        # WebConsole has no native command consumer. A dry run must resolve
        # simulated commands without waiting for the native app's ACK timeout.
        if not endpoint:
            hook = 'if (t === "computer.label.updated") {'
            if server.CONSOLE_HTML.count(hook) != 1:
                raise RuntimeError("MiniSkydive console protocol changed")
            server.CONSOLE_HTML = server.CONSOLE_HTML.replace(hook, """
    if (t === "computer.commands") {
      const results = (d.cmds || []).map(cmd => ({
        cmd_id: cmd.cmd_id, ok: cmd.mode === "dry-run", simulated: true, exec_ms: 0
      }));
      ws.send(JSON.stringify({type:"computer.command.results", data:{results}}));
      return;
    }
    """ + hook)
    if engine == "freefall":
        server.CONSOLE_HTML = server.CONSOLE_HTML.replace("MiniSkydive Console", "Freefall").replace(
            '<select id="targetSelect">', '<select id="targetSelect" disabled>')
    if config.get("floating"):
        # No polling or ADB scans during local control. Preview is opt-in.
        for old, new in [
            ('src="/v1/device/screenshot.jpg"', ''),
            ('function refreshScreen() {', 'function refreshScreen() { if (!document.body.classList.contains("preview")) return;'),
            ('loadDeviceInfo();\nconnectWS();', 'connectWS();'),
            ('if (e.key === "Enter") sendPrompt();', 'if (e.key === "Enter" && !e.isComposing) sendPrompt();'),
        ]:
            if old not in server.CONSOLE_HTML:
                raise RuntimeError("Console protocol changed")
            server.CONSOLE_HTML = server.CONSOLE_HTML.replace(old, new)
    routes = {"/console", "/v1/device", "/v1/device/screenshot.jpg", "/v1/session"}

    async def private(scope, receive, send):
        if scope["type"] != "lifespan":
            headers = dict(scope["headers"])
            if (headers.get(b"x-vivi-session") != message["nonce"].encode()
                    or scope["path"] not in routes):
                if scope["type"] == "websocket":
                    await send({"type": "websocket.close"})
                else:
                    await send({"type": "http.response.start", "status": 403, "headers": []})
                    await send({"type": "http.response.body", "body": b""})
                return
        await service(scope, receive, send)

    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        cfg.server.port = sock.getsockname()[1]
        instance = uvicorn.Server(uvicorn.Config(private, access_log=False, log_level="error", ws="websockets"))
        task = asyncio.create_task(instance.serve(sockets=[sock]))
        while not instance.started:
            if task.done():
                return await task
            await asyncio.sleep(.05)
        print("READY", cfg.server.port, flush=True)
        await task


def watch_parent():
    for line in sys.stdin.buffer:
        set_locale(json.loads(line).get("locale"))
    os._exit(0)


if __name__ == "__main__":
    if "--verify-freefall" in sys.argv:
        from verify_brain import verify
        asyncio.run(verify())
    elif "--permissions" in sys.argv and sys.platform == "darwin":
        import Quartz
        from skydive_agent.actions.executor import check_macos_permissions
        permissions = check_macos_permissions()
        print(json.dumps({
            "screen": permissions["screen_recording"],
            "access": permissions["accessibility"],
            "input": bool(Quartz.CGPreflightListenEventAccess()),
        }))
    elif "--schema" in sys.argv:
        print(json.dumps(defaults()))
    else:
        # Read the launch envelope before starting the EOF watchdog.
        async def main():
            task = asyncio.create_task(run())
            await asyncio.sleep(0)
            threading.Thread(target=watch_parent, daemon=True).start()
            await task
        asyncio.run(main())
