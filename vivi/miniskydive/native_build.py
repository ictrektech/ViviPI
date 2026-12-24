"""Stage the pinned upstream front ends. The release signer signs nested apps inside out."""
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys


def patch(file, old, new):
    text = file.read_text(encoding="utf8")
    if old not in text:
        raise RuntimeError(f"Native interface changed in {file.name}: {old[:42]}")
    file.write_text(text.replace(old, new), encoding="utf8")


def adapt_mini(src):
    kit = src / "MiniSkydiveKit"
    client = kit / "Session/SkydiveSessionClient.swift"
    vm = src / "MiniSkydiveApp/MiniSkydiveViewModel.swift"
    patch(kit / "Core/BrainLauncher.swift", ") async -> StartOutcome {", ''') async -> StartOutcome {
        if let endpoint = ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] {
            return wsURL.absoluteString == endpoint ? .alreadyRunning : .failed("Reconnect from Vivi")
        }''')
    patch(vm, 'let savedWS = defaults.string(forKey: "ms.brainWSURL")', 'let savedWS = ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] ?? defaults.string(forKey: "ms.brainWSURL")')
    patch(vm, 'URL(string: brainWSURL.trimmingCharacters', 'URL(string: ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] ?? brainWSURL.trimmingCharacters')
    patch(client, 'let task = urlSession.webSocketTask(with: wsURL)', '''guard let endpoint = ProcessInfo.processInfo.environment["VIVI_ENDPOINT"],
              endpoint == wsURL.absoluteString else { return }
        let task = urlSession.webSocketTask(with: Self.viviRequest(wsURL))''')
    patch(client, '    private func openSocket() {', '''    public static func viviRequest(_ url: URL) -> URLRequest {
        var request = URLRequest(url: url)
        let env = ProcessInfo.processInfo.environment
        if let raw = env["VIVI_ENDPOINT"], let base = URL(string: raw),
           url.host == "127.0.0.1", url.port == base.port {
            request.setValue(env["VIVI_SESSION"], forHTTPHeaderField: "X-Vivi-Session")
        }
        return request
    }

    private func openSocket() {''')
    patch(client, 'var req = URLRequest(url: url)', 'var req = Self.viviRequest(url)')
    patch(vm, 'var req = URLRequest(url: url)', 'var req = SkydiveSessionClient.viviRequest(url)')
    patch(vm, 'URLSession.shared.data(from: url)', 'URLSession.shared.data(for: SkydiveSessionClient.viviRequest(url))')


def adapt_freefall(src):
    state = src / "FreefallApp/AppState.swift"
    main = src / "FreefallApp/main.swift"
    patch(state, 'brainURL = d.string(forKey: "brainURL")', 'brainURL = ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] ?? d.string(forKey: "brainURL")')
    patch(state, 'autoStartBrain = d.object(forKey: "autoStartBrain") as? Bool ?? true', 'autoStartBrain = false')
    patch(state, 'guard let url = BrainLaunch.sessionURL(brainURL) else {', 'guard let url = BrainLaunch.sessionURL(ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] ?? brainURL) else {')
    patch(state, 'guard autoStartBrain, BrainLaunch.localEndpoint(url.absoluteString) != nil else {', '''if ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] != nil {
            openSession(at: url)
            return
        }
        guard autoStartBrain, BrainLaunch.localEndpoint(url.absoluteString) != nil else {''')
    patch(state, 'if let own = brain.ownerConnection(for: url) {', '''if let endpoint = ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] {
            guard endpoint == url.absoluteString, let token = ProcessInfo.processInfo.environment["VIVI_SESSION"] else { return }
            cfg.brainURL = url
            cfg.ownerToken = token
        } else if let own = brain.ownerConnection(for: url) {''')
    # Model selection and signed updates belong to Vivi. Keep Freefall's consent and permission checks.
    start = main.read_text().index('        let u = UpdateController(state: state)')
    end = main.read_text().index('        let item = NSStatusBar', start)
    patch(main, main.read_text()[start:end], '        installMenu()\n')
    patch(main, 'appMenu.addItem(updateItem)', 'updateItem.isHidden = true')
    patch(main, '        if !state.onboarded {\n            state.pickFirstModel {}', '''        if ProcessInfo.processInfo.environment["VIVI_ENDPOINT"] != nil {
            state.connect()
            if state.disclosureAccepted { openCommandBox() }
        } else if !state.onboarded {
            state.pickFirstModel {}''')


def mac_app(repo, name, out, tmp):
    source = tmp / (name + "-swift")
    shutil.copytree(repo / "app", source, ignore=shutil.ignore_patterns(".build", "build"), dirs_exist_ok=True)
    (adapt_mini if name == "MiniSkydive" else adapt_freefall)(source / "Sources")
    swift = ["swift", "build", "-c", "release"]
    subprocess.run([*swift, "--product", name + "App"], cwd=source, check=True)
    binary = Path(subprocess.check_output([*swift, "--show-bin-path"], cwd=source, text=True).strip()) / (name + "App")
    dest = out / (name + ".app") / "Contents"
    for directory in ("MacOS", "Resources"):
        (dest / directory).mkdir(parents=True, exist_ok=True)
    shutil.copy2(binary, dest / "MacOS" / name)
    resources = source / "Resources"
    info = plistlib.loads((resources / (name + "-Info.plist")).read_bytes())
    info["CFBundleIdentifier"] = "com.ictrek." + os.environ["GITHUB_REPOSITORY"].split("/")[-1].lower() + "." + name.lower()
    assert info["CFBundleExecutable"] == name
    (dest / "Info.plist").write_bytes(plistlib.dumps(info))
    for asset in ("AppIcon.icns", "BrandMark.png"):
        if (resources / asset).exists():
            shutil.copy2(resources / asset, dest / "Resources")
    if name == "Freefall":
        shutil.copy2(repo / "src/freefall/model_picks.json", dest / "Resources")

    subprocess.run(["codesign", "--force", "--sign", "-", str(dest.parent)], check=True)


def windows(mini, freefall, out, tmp):
    ui = tmp / "miniskydive_win.py"
    shutil.copy2(mini / "windows/miniskydive_win.py", ui)
    patch(ui, 'websockets.connect(self.ws_url,', 'websockets.connect(self.ws_url, additional_headers={"X-Vivi-Session": os.environ["VIVI_SESSION"]}, proxy=None,')
    patch(ui, '_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))',
          '''_NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_NO_PROXY_OPENER.addheaders = [("X-Vivi-Session", os.environ["VIVI_SESSION"])]''')
    patch(ui, 'await asyncio.to_thread(self._hydrate_saved_settings_to_backend)', 'pass  # Vivi supplied this session')
    patch(ui, 'def _load_saved_win_settings() -> dict[str, Any]:', 'def _load_saved_win_settings() -> dict[str, Any]:\n    return {}')
    patch(ui, '_save_win_settings(persist_rec)', 'pass  # Never persist plaintext API keys')
    patch(ui, 'if relaunch_windows_as_admin():', 'if False:  # Relaunch from the host to keep lifecycle ownership')
    clients = tmp / "clients"
    shutil.copytree(freefall / "clients", clients, ignore=shutil.ignore_patterns("target"), dirs_exist_ok=True)
    lib = clients / "windows/src/lib.rs"
    # Keep the upstream recipient gate. Deliver the question and task over
    # separate pipe records so neither appears in a process listing.
    patch(lib, 'let args: Vec<String> = std::env::args().skip(1).collect();', r"""
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    if std::env::var_os("VIVI_ENDPOINT").is_some() {
        let mut goal = String::new();
        if std::io::stdin().read_line(&mut goal).is_err() || goal.trim().is_empty() { return 2; }
        args.extend(["--text".to_string(), goal.trim().to_string()]);
    }""")
    patch(lib, 'Gate::terminal(a.yes)', r"""Gate::new(None, false, Box::new(|question| {
        eprintln!("VIVI_CONSENT {}", question.replace('\n', " "));
        let mut reply = String::new();
        match std::io::stdin().read_line(&mut reply) {
            Ok(_) if reply.trim() == "yes" => Some("yes".into()),
            _ => None,
        }
    }))""")
    cargo = tmp / "ff-target"
    subprocess.run(["cargo", "build", "--locked", "--release", "--bin", "freefall-windows",
                    "--target-dir", str(cargo)], cwd=clients, check=True)
    shutil.copy2(cargo / "release/freefall-windows.exe", out)


def build_clients(mini, freefall, out, tmp):
    tmp.mkdir(parents=True, exist_ok=True)
    out.mkdir(parents=True, exist_ok=True)
    if sys.platform == "darwin":
        mac_app(mini, "MiniSkydive", out, tmp)
        mac_app(freefall, "Freefall", out, tmp)
    elif sys.platform == "win32":
        windows(mini, freefall, out, tmp)
