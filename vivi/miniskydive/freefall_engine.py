"""Run the upstream Freefall brain, safety gate and OS executor under the Vivi console."""
import asyncio
import sys
import time

from freefall.act.backend import make_input_backend
from freefall.act.executor import Executor
from freefall.act.interrupt import UserInputMonitor
from freefall.brain import Brain, BrainConfig
from freefall.capture.backends import make_backend
from freefall.capture.capturer import Capturer
from freefall.capture.displays import cursor_position, pick_display
from freefall.capture.ring import FrameRing
from freefall.clock import SessionClock
from freefall.decide.local import LocalDecider
from freefall.providers.openai_compatible import OpenAICompatibleProvider
from freefall.safety import KillSwitch, SafetyGate
from skydive_agent.agent.runtime import SkyDiveRuntime
from skydive_agent.api import server


class ScreenUnavailable(RuntimeError):
    pass


async def refuse(command, verdict):
    # There is no terminal attached. Never silently approve a confirmation.
    return False


async def plan(cfg, goal, language, live, fixture=None):
    clock, switch, ring = SessionClock(), KillSwitch(), FrameRing()
    decider = LocalDecider()
    executor = Executor(make_input_backend(live), clock, switch, live=live)
    provider = OpenAICompatibleProvider(cfg.llm.model, cfg.llm.api_key_value, cfg.llm.base_url)
    brain = Brain(provider=provider, decider=decider, ring=ring, executor=executor,
                  gate=SafetyGate(decider, confirm=refuse, live=live), clock=clock,
                  killswitch=switch, printer=lambda _: None,
                  cursor=cursor_position if fixture is None else None,
                  config=BrainConfig(language=language, dry_run=not live, draw=False,
                                     max_turns=max(1, min(60, cfg.agent.max_steps_per_task)),
                                     max_tokens=cfg.llm.action_max_tokens, show_events=False))
    capture = monitor = None
    loop = asyncio.get_running_loop()

    def stop(*_):
        switch.trigger("user input or capture interrupted")
        loop.call_soon_threadsafe(executor.release_all)

    try:
        if fixture is not None:
            if live:
                raise ValueError("Fixture requires dry run")
            ring.push(fixture)
        else:
            capture = Capturer(make_backend(), pick_display(), clock, ring,
                               on_capture_lost=stop)
            if live:
                monitor = UserInputMonitor(switch, on_user_input=stop, on_kill=stop).start()
                if monitor.error:
                    raise PermissionError("input monitoring")
                executor.user_event_count = lambda: monitor.user_events
            try:
                if await asyncio.to_thread(capture.capture_once) is None:
                    raise RuntimeError("missing initial frame")
            except Exception as exc:
                raise ScreenUnavailable from exc
            capture.start()
        result = await brain.run(goal)
        return result, brain.said
    finally:
        switch.trigger("session ended")
        executor.release_all()
        if monitor:
            monitor.stop()
        if capture:
            capture.stop()


def install(cfg, get_language):
    from skydive_agent.api import skydive_session
    dry = cfg.agent.dry_run
    cfg.agent.device_target = "windows" if sys.platform == "win32" else "macos"
    cfg.agent.proactive_screen_watch = cfg.agent.early_action_on_partial = False
    cfg.agent.allow_slow_bash = cfg.context.prefill_on_rollover = False
    cfg.context.persistent_desktop_memory = cfg.context.restore_recent_memory = False

    class Runtime(SkyDiveRuntime):
        async def _run_goal(self, goal, *, source, **kwargs):
            if kwargs.get("proactive_watch") or kwargs.get("early_partial"):
                return {"status": "early_noop"}
            language = get_language()
            status, turns = "error", 0
            try:
                await self._emit("task.started", goal=goal, source=source)
                result, spoken = await plan(self.cfg, goal, language, not (dry or self.cfg.agent.dry_run))
                turns = result.turns
                status = {"done": "completed", "asked": "completed", "max_turns": "max_steps"}.get(result.status, result.status)
                if status == "error":
                    raise RuntimeError("Freefall failed")
                for line in dict.fromkeys([*spoken, result.summary or result.status]):
                    await self._emit("freefall.say", text=line)
            except Exception as exc:
                if isinstance(exc, ScreenUnavailable):
                    message = "无法读取屏幕，已停止任务。请检查屏幕录制权限。" if language == "zh" else "Task stopped: screen capture failed. Check screen access."
                elif isinstance(exc, PermissionError):
                    message = "请允许输入监控并重新启动" if language == "zh" else "Allow Input Monitoring and restart"
                else:
                    message = "请检查屏幕权限与视觉模型的流式接口" if language == "zh" else "Check screen permissions and streaming vision model"
                await self._emit("error", message=message)
            finally:
                self.last_action_finished_at = time.monotonic()
                self._state, self._current_goal = "idle", None
            await self._emit("task.completed", status=status, goal=goal, total_steps=turns)
            return {"status": status, "goal": goal}

    class Session(server.SkydiveAppSession):
        async def _on_runtime_event(self, ev):
            if ev.type == "freefall.say":
                await self.emit("say", text=ev.data["text"])
            else:
                await super()._on_runtime_event(ev)

    # One worker owns exactly one engine. Keep the shared console, ASR and cancellation.
    skydive_session.SkyDiveRuntime = Runtime
    server.SkydiveAppSession = Session
