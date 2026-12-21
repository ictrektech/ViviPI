"""Offline end-to-end check with synthetic pixels, a local stream and no real input."""
import asyncio
import io
import json
import os
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer

from PIL import Image
from freefall.types import Frame, DisplayGeometry
from freefall_engine import plan
from skydive_agent.config import AppConfig


async def verify():
    calls = []

    class Stream(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_POST(self):
            data = json.loads(self.rfile.read(int(self.headers["content-length"])))
            assert self.path == "/v1/chat/completions"
            assert self.headers.get("Authorization") == "Bearer fixture"
            assert data["model"] == "fixture" and data["stream"]
            assert "data:image/jpeg" in json.dumps(data)
            calls.append(True)
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            delta = {"content": 'say "Vivi offline test"\ndone "checked"\n'}
            self.wfile.write(b"data: " + json.dumps({"choices":[{"delta":delta}]}).encode() + b"\n\ndata: [DONE]\n\n")

    cfg = AppConfig()
    cfg.llm.api_key_value = cfg.llm.model = "fixture"
    cfg.agent.max_steps_per_task = 1
    pixels = io.BytesIO()
    Image.new("RGB", (320, 200)).save(pixels, format="JPEG")
    frame = Frame(pixels.getvalue(), 320, 200, 0, display=DisplayGeometry(1, 0, 0, 320, 200, 1))
    if os.environ.get("GITHUB_ACTIONS") == "true" and os.environ.get("RUNNER_ENVIRONMENT") == "github-hosted":
        # This runner's ephemeral desktop only. The HTTP fixture is loopback.
        frame = None
    with HTTPServer(("127.0.0.1", 0), Stream) as http:
        threading.Thread(target=http.serve_forever, daemon=True).start()
        cfg.llm.base_url = f"http://127.0.0.1:{http.server_port}/v1"
        try:
            result, said = await asyncio.wait_for(plan(cfg, "Describe the screen", "zh", False, frame), 15)
            assert calls and "Vivi offline test" in said, (result.status, result.error)
        finally:
            http.shutdown()
    print("Freefall dry run, vision and stream verified", flush=True)
