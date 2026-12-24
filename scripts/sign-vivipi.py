"""Sign the paired release in the isolated macOS job."""
import re
import base64
import hashlib
import json
import os
import plistlib
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile


ROOT = Path(__file__).resolve().parents[1]
OPENSSL = shutil.which("openssl", path="/opt/homebrew/opt/openssl@3/bin:/opt/homebrew/bin:/usr/local/opt/openssl@3/bin:/usr/local/bin")


def run(*args, **kwargs):
    result = subprocess.run(args, **kwargs)
    if result.returncode:
        raise SystemExit(f"{args[0]} failed with status {result.returncode}")
    return result


def read(*args):
    return run(*args, text=True, stdout=subprocess.PIPE).stdout.strip()



def release_inputs():
    os.umask(0o077)
    version = Path("VERSION").read_text().strip()
    upstream = json.loads(Path("package.json").read_text())["version"].split("-", 1)[0]
    if (os.environ["GITHUB_REPOSITORY"] != "ictrektech/ViviPI"
            or os.environ["GITHUB_REF"] != "refs/tags/vivipi-v" + version
            or os.environ["GITHUB_EVENT_NAME"] not in ("push", "workflow_dispatch")
            or not re.fullmatch(r"\d+\.\d+\.\d+", upstream)
            or not re.fullmatch(re.escape(upstream) + r"-vos\.(0[1-9]|[1-9][0-9])", version)):
        raise RuntimeError("Unexpected release source")
    cert = {"identity": "Developer ID Application: Vivibit Inc. (Z8MNM7RZ3U)",
            "p12Base64": os.environ.pop("APPLE_P12_BASE64"),
            "password": os.environ.pop("APPLE_P12_PASSWORD")}
    asc = {"keyId": os.environ.pop("APPLE_KEY_ID"), "issuerId": os.environ.pop("APPLE_ISSUER_ID"),
           "privateKeyBase64": os.environ.pop("APPLE_P8_BASE64")}
    update = base64.b64decode(os.environ.pop("UPDATE_SIGNING_KEY_BASE64"), validate=True)
    data = subprocess.check_output(
        ["/usr/bin/openssl", "pkcs12", "-clcerts", "-nokeys", "-passin", "env:P12_PASSWORD"],
        input=base64.b64decode(cert["p12Base64"], validate=True), env={"P12_PASSWORD": cert["password"]})
    leaf = subprocess.check_output(["/usr/bin/openssl", "x509", "-outform", "DER"], input=data)
    if hashlib.sha256(leaf).hexdigest() != "016da30a88c824f46e4fffa9d6e26e186a4005aa5d1f717683ae07b62d3b0932":
        raise RuntimeError("Unexpected Developer ID certificate")
    return version, {"certificates": {"developerIdApplication": cert}, "appStoreConnect": asc}, update

def sign_bundle(app, identity, keychain):
    # Sign leaf Mach-O files before the frameworks, helpers and main bundle.
    command = ["codesign", "--force", "--timestamp", "--options", "runtime",
               "--keychain", keychain, "--sign", identity]
    entitlements = ROOT / "apps/desktop/build"
    magics = {bytes.fromhex(value) for value in
              ("cffaedfe", "feedfacf", "cefaedfe", "feedface", "cafebabe", "cafebabf")}
    for parent, dirs, files in os.walk(app, topdown=False):
        folder = Path(parent)
        # codesign treats the main executable as its enclosing bundle. Sign it
        # with the bundle once every nested helper has its final signature.
        principal = None
        info = folder.parent / "Info.plist"
        if folder.name == "MacOS" and info.is_file():
            with info.open("rb") as source:
                principal = plistlib.load(source).get("CFBundleExecutable")
        for filename in files:
            if filename == principal:
                continue
            item = folder / filename
            if item.is_symlink() or not item.is_file():
                continue
            with item.open("rb") as source:
                if source.read(4) not in magics:
                    continue
            if "Mach-O" in read("file", "-b", item):
                run(*command, item)
        if folder == app or folder.suffix in (".app", ".framework", ".xpc", ".appex"):
            plist = "entitlements.mac.plist"
            profile = entitlements / plist
            if folder.name in ("MiniSkydive.app", "Freefall.app"):
                profile = ROOT / "vivi/miniskydive" / (folder.stem + ".entitlements")
            run(*command, "--entitlements", profile, folder)
    run("codesign", "--verify", "--deep", "--strict", app)


def prepare(version, arch, output):
    prefix = f"ViviPI-{version}-mac-{arch}"
    stage = output / arch
    stage.mkdir()
    source = Path("unsigned") / ("desktop-mac-" + arch)
    app = stage / "ViviPI.app"
    run("ditto", "-x", "-k", source / (prefix + ".zip"), stage)
    info = app / "Contents/Info.plist"
    if app.is_symlink() or read("plutil", "-extract", "CFBundleIdentifier", "raw", info) != "com.ictrek.vivipi":
        raise SystemExit("Unexpected application bundle")
    if read("plutil", "-extract", "CFBundleShortVersionString", "raw", info) != version:
        raise SystemExit("Unexpected application version")
    expected = "x86_64" if arch == "x64" else arch
    if read("lipo", "-archs", app / "Contents/MacOS/ViviPI").split() != [expected]:
        raise SystemExit(f"Unexpected application architecture for {arch}")
    updater = Path("vivi/vos/vivi-vos-update.mjs")
    if (app / "Contents/Resources" / updater).read_bytes() != (ROOT / updater).read_bytes():
        raise SystemExit("Packaged updater does not match the release source")
    for link in app.rglob("*"):
        if link.is_symlink() and not link.resolve().is_relative_to(app.resolve()):
            raise SystemExit("External symlink in application")
    return app, output / prefix


def notarize(app, prefix, credentials, keychain, key):
    identity = credentials["certificates"]["developerIdApplication"]["identity"]
    sign_bundle(app, identity, keychain)
    image = prefix.parent / (prefix.name + ".dmg")
    archive = prefix.parent / (prefix.name + ".zip")
    image_source = app.parent / "volume"
    image_source.mkdir()
    app = app.rename(image_source / app.name)
    (image_source / "Applications").symlink_to("/Applications")
    run("hdiutil", "create", "-volname", "ViviPI", "-srcfolder", image_source,
        "-format", "UDZO", "-fs", "HFS+", image)
    run("codesign", "--timestamp", "--keychain", keychain, "--sign", identity, image)
    asc = credentials["appStoreConnect"]
    result = json.loads(read("xcrun", "notarytool", "submit", image, "--key", key,
                             "--issuer", asc["issuerId"], "--key-id", asc["keyId"],
                             "--wait", "--output-format", "json"))
    if result.get("status") != "Accepted":
        raise SystemExit(f"Apple notarization failed for {image.name}, submission {result.get('id')}")
    for artifact in (app, image):
        run("xcrun", "stapler", "staple", artifact)
        run("xcrun", "stapler", "validate", artifact)
        run("codesign", "--verify", "--strict", artifact)
    run("spctl", "--assess", "--type", "execute", app)
    run("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", app, archive)
    return [image, archive]


def sign_update(files, version, pem, output):
    hashes = {}
    for file in files:
        with file.open("rb") as source:
            hashes[file.name] = hashlib.file_digest(source, "sha256").hexdigest()
    payload = json.dumps({"version": version, "hashes": hashes}, sort_keys=True)
    signature = run(OPENSSL, "dgst", "-sha256", "-sign", pem,
                    input=payload.encode(), stdout=subprocess.PIPE).stdout
    update = output / "ViviPI-update.json"
    update.write_text(json.dumps({"payload": payload, "signature": base64.b64encode(signature).decode()}))
    return update


def sign(inputs, output, header, proof, windows, version, common, update):
    cert = common["certificates"]["developerIdApplication"]
    results = []
    with tempfile.TemporaryDirectory(dir=output) as scratch:
        private = Path(scratch)
        p12 = private / "identity.p12"
        p12.write_bytes(base64.b64decode(cert["p12Base64"], validate=True))
        key = private / "AuthKey.p8"
        key.write_bytes(base64.b64decode(common["appStoreConnect"]["privateKeyBase64"], validate=True))
        chain = private / "release.keychain-db"
        password = secrets.token_hex(32)
        previous = [line.strip().strip('"') for line in read("security", "list-keychains", "-d", "user").splitlines()]
        run("security", "create-keychain", "-p", password, chain)
        try:
            run("security", "list-keychains", "-d", "user", "-s", chain, *previous)
            run("security", "unlock-keychain", "-p", password, chain)
            run("security", "set-keychain-settings", "-lut", "21600", chain)
            run("security", "import", p12, "-k", chain, "-P", cert["password"],
                "-T", "/usr/bin/codesign", stdout=subprocess.DEVNULL)
            run("security", "set-key-partition-list", "-S", "apple-tool:,apple:", "-s",
                "-k", password, chain, stdout=subprocess.DEVNULL)
            identities = read("security", "find-identity", "-v", "-p", "codesigning", chain)
            matches = [line.split()[1] for line in identities.splitlines() if cert["identity"] in line]
            if len(matches) != 1:
                raise SystemExit("Expected one valid Vivibit Developer ID identity")
            cert["identity"] = matches[0]
            run("security", "unlock-keychain", "-p", password, chain)
            for app, prefix in inputs:
                results.extend(notarize(app, prefix, common, chain, key))
            manifest = private / "manifest"
            lines = [header]
            for file in results:
                with file.open("rb") as source:
                    lines.append(hashlib.file_digest(source, "sha256").hexdigest() + "  " + file.name)
            manifest.write_text("\n".join(lines) + "\n")
            pem = private / "signer.pem"
            run(OPENSSL, "pkcs12", "-legacy", "-in", p12, "-passin", "stdin",
                "-clcerts", "-nodes", "-out", pem, input=(cert["password"] + "\n").encode())
            run(OPENSSL, "cms", "-sign", "-binary", "-nodetach", "-md", "sha256",
                "-signer", pem, "-in", manifest, "-outform", "DER", "-out", proof)
            update_key = private / "update.pem"
            update_key.write_bytes(update)
            results.append(sign_update([*results, windows], version, update_key, output))
        finally:
            run("security", "delete-keychain", chain)
            run("security", "list-keychains", "-d", "user", "-s", *previous)

    return results


if __name__ == "__main__":
    version, credentials, update = release_inputs()
    dest = Path("signed")
    dest.mkdir()
    run_id = os.environ["GITHUB_RUN_ID"]
    attempt = os.environ["GITHUB_RUN_ATTEMPT"]
    header = f"{os.environ['GITHUB_REPOSITORY']} {os.environ['GITHUB_SHA']} {run_id} {attempt} {version}"
    windows = Path("unsigned/desktop-win-x64") / f"ViviPI-{version}-win-x64.exe"
    with tempfile.TemporaryDirectory(dir=os.environ["RUNNER_TEMP"]) as scratch:
        work = Path(scratch)
        inputs = [prepare(version, arch, work) for arch in ("arm64", "x64")]
        proof = work / f"mac-{run_id}-{attempt}.cms"
        assets = sign(inputs, work, header, proof, windows, version, credentials, update)
        for asset in [*assets, proof]:
            shutil.move(asset, dest / asset.name)
