#!/usr/bin/env python3
"""Bundle San Studio for macOS and Windows using Python 3.9+ and pinned Node binaries."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import tarfile
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
NODE = "v24.24.0"
BASE = f"https://nodejs.org/dist/{NODE}/"
# Pinned from https://nodejs.org/dist/v24.24.0/SHASUMS256.txt.
# Review the official checksums before changing NODE.
TARGETS = {
    "macos-arm64": ("darwin-arm64.tar.gz", "a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14"),
    "macos-x64": ("darwin-x64.tar.gz", "584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272"),
    "windows-arm64": ("win-arm64.zip", "e182bd1026a6811c5ef22d8380dcc0bbb78006f752ee911f830f9b418e0da22f"),
    "windows-x64": ("win-x64.zip", "97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc"),
}

# Explicit filenames prevent workspace data, tests, unrelated screenshots and editor files
# from entering releases, even when the build is run in an unclean checkout.
DESKTOP = """
agent.mjs appearance.mjs cdp.mjs composer-beam.mjs composer-buddy.mjs composer-particles.mjs
crab-LICENSE.txt custom-period.mjs daemon.mjs history.mjs i18n.mjs live-quota.mjs portable-install.mjs
mount-sidebar.mjs overview.html periods.mjs power-slider.css quota-ring.mjs release-format.mjs
renderer.mjs report.mjs requests-quota.mjs rollout-lines.mjs studio-events.mjs studio-feed.mjs
studio-home.mjs studio-identity.mjs studio-info.mjs studio-mascots-LICENSE.txt studio-mascots.mjs
studio-panels.css studio-progress.mjs studio.css studio.mjs vendor/agy/LICENSE
vendor/agy/composer-gl.mjs vendor/agy/sidebar-beam.css win32.mjs
""".split()
DOCS = ("README.md", "README.en.md", "docs/INSTALL_AGENT.md", "docs/PRIVACY.md", "THIRD_PARTY_NOTICES.md")
IMAGES = ("docs/assets/hero.png", "docs/assets/home.png", "docs/assets/details.png")
LAUNCHERS = ("Start", "Install", "Status", "Uninstall")
PRIVATE = re.compile(
    rb"(?i)(?:/Users/[^/\s]+/|[a-z]:[\\/]+Users[\\/]+[^\\/\s]+[\\/]|/home/[^/\s]+/|"
    rb"-----BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY-----|(?:gh[pousr]_|github_pat_|sk-)[a-z0-9_-]{20,})"
)


def digest(path):
    h = hashlib.sha256()
    with path.open("rb") as src:
        for block in iter(lambda: src.read(1024 * 1024), b""):
            h.update(block)
    return h.hexdigest()


def get_archive(cache, target, offline):
    suffix, checksum = TARGETS[target]
    name = f"node-{NODE}-{suffix}"
    path = cache / name
    if not path.exists():
        if offline:
            raise ValueError(f"Offline cache missing {name}")
        print(f"Downloading {BASE}{name}", flush=True)
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            part = Path(tmp) / name
            with urllib.request.urlopen(BASE + name, timeout=120) as src, part.open("wb") as dest:
                shutil.copyfileobj(src, dest, length=1024 * 1024)
            if digest(part) != checksum:
                raise ValueError(f"Download checksum mismatch for {name}")
            part.replace(path)
    if path.is_symlink() or not path.is_file() or digest(path) != checksum:
        raise ValueError(f"Untrusted cache entry or SHA-256 mismatch for {name}")
    return path


def sources(preview):
    files = {}
    required = ["package.json", "LICENSE", *("desktop/" + name for name in DESKTOP)]
    wrappers = [f"{name}.{ext}" for name in LAUNCHERS for ext in ("command", "cmd")]
    for name in required + list(DOCS) + list(IMAGES) + wrappers:
        path = ROOT / name
        if path.resolve() != path or path.is_symlink():
            raise ValueError(f"Refusing linked file {name}")
        if not path.is_file() and preview and name not in required:
            print(f"Preview only, omitting missing {name}")
            continue
        data = path.read_bytes()
        if name in IMAGES:
            if not data.startswith(b"\x89PNG\r\n\x1a\n"):
                raise ValueError(f"Invalid PNG: {name}")
        elif not data.strip() or b"\0" in data or PRIVATE.search(data):
            raise ValueError(f"Empty file, binary data or private material in {name}")
        if name.endswith(".command"):
            data = data.replace(b"\r\n", b"\n")
        if name.endswith(".cmd"):
            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        files[name] = data
    package = json.loads(files["package.json"])
    version = package["version"]
    if package["name"] != "codex-san-studio" or not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError("Expected a stable codex-san-studio package version")
    return version, files


def entry(name, executable=False):
    # Fixed dates, modes and order avoid packaging local timestamps or permissions.
    info = zipfile.ZipInfo("San-Studio/" + name, (2026, 1, 1, 0, 0, 0))
    info.create_system = 3
    info.external_attr = (stat.S_IFREG | (0o755 if executable else 0o644)) << 16
    info.compress_type = zipfile.ZIP_DEFLATED
    return info


def add_runtime(out, archive, windows):
    # Read two regular members directly. Never extract an upstream directory.
    prefix = archive.name.removesuffix(".zip").removesuffix(".tar.gz") + "/"
    binary = "node.exe" if windows else "bin/node"
    reader = zipfile.ZipFile(archive) if windows else tarfile.open(archive, "r:gz")
    with reader:
        for name in ("LICENSE", binary):
            if windows:
                src = reader.open(prefix + name)
            else:
                member = reader.getmember(prefix + name)
                if not member.isfile():
                    raise ValueError(f"Not a regular file in Node archive: {name}")
                src = reader.extractfile(member)
            target = entry("runtime/" + Path(name).name, name == binary)
            with src, out.open(target, "w") as dest:
                shutil.copyfileobj(src, dest, length=1024 * 1024)


def bundle(path, files, archive, windows):
    skip = ".command" if windows else ".cmd"
    with zipfile.ZipFile(path, "x") as out:
        for name, data in sorted(files.items()):
            if not name.endswith(skip):
                out.writestr(entry(name, name.endswith((".command", ".cmd"))), data)
        add_runtime(out, archive, windows)
    with zipfile.ZipFile(path) as check:
        bad = check.testzip()
        if bad:
            raise ValueError(f"Corrupt zip member: {bad}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", type=Path, default=DIST / ".cache", help="Node.js archive cache")
    parser.add_argument("--offline", action="store_true", help="Fail if any Node.js archive is missing")
    parser.add_argument("--allow-incomplete", action="store_true",
                        help="Build into dist/preview, allowing missing docs and launchers")
    args = parser.parse_args()
    destination = DIST / "preview" if args.allow_incomplete else DIST
    version, files = sources(args.allow_incomplete)
    cache = args.cache.expanduser().resolve()
    cache.mkdir(parents=True, exist_ok=True)
    destination.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=destination) as tmp:
        checksums = []
        for target in TARGETS:
            archive = get_archive(cache, target, args.offline)
            path = Path(tmp) / f"San-Studio-v{version}-{target}.zip"
            print(f"Verified {archive.name}, building {path.name}", flush=True)
            bundle(path, files, archive, target.startswith("windows-"))
            checksums.append(f"{digest(path)}  {path.name}\n")
        sums = Path(tmp) / "SHA256SUMS.txt"
        sums.write_bytes("".join(checksums).encode("ascii"))
        for path in sorted(Path(tmp).glob("*.zip")):
            os.replace(path, destination / path.name)
        os.replace(sums, destination / sums.name)
    print(f"Packages and SHA256SUMS.txt ready in {destination}")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, tarfile.TarError, zipfile.BadZipFile) as exc:
        raise SystemExit(f"Packaging failed: {exc}") from exc
