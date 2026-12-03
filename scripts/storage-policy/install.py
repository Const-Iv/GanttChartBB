#!/usr/bin/env python3
"""Install an exact verified storage-policy package without restarting applications."""

import argparse
import base64
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile

ROOT = Path("/opt/bb-storage-policy")
CONFIG = Path("/etc/bb-storage-policy/policy.json")
MANIFEST = ROOT / "installation.json"
UNIT_ROOT = Path("/etc/systemd/system")
WRAPPER_PATH = Path("/usr/local/sbin/bb-storage-policy")
UNITS = ["bb-storage-check.service", "bb-storage-check.timer", "bb-storage-backup.service", "bb-storage-backup.timer", "bb-storage-versions.service", "bb-storage-cache.service", "bb-storage-events.service"]
WRAPPER = "#!/bin/sh\n# Managed by bb-storage-policy\nexec /usr/bin/python3 /opt/bb-storage-policy/current/runner.py --config /etc/bb-storage-policy/policy.json \"$@\"\n"


def sha(path):
    h = hashlib.sha256()
    with open(path, "rb") as stream:
        for data in iter(lambda: stream.read(4 * 1024 * 1024), b""):
            h.update(data)
    return h.hexdigest()


def safe(path):
    for value in [path, *path.parents]:
        if value.is_symlink():
            raise RuntimeError("Symlink in installation data path")
    return path


def write_new(path, data, mode=0o600):
    safe(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "wb") as stream:
        stream.write(data)
        stream.flush()
        os.fsync(stream.fileno())
    sync_directory(path.parent)


def sync_directory(path):
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def replace_owned(path, data, mode=0o600):
    temporary = path.with_name(path.name + ".recover-" + os.urandom(8).hex())
    write_new(temporary, data, mode)
    os.replace(temporary, path)
    sync_directory(path.parent)


def recover_installation():
    pending = safe(ROOT / "install.pending.json")
    if not pending.exists():
        return
    transaction = json.loads(pending.read_text())
    receipt = json.loads(safe(Path(transaction["receipt"])).read_text())
    allowed = {str(CONFIG), str(WRAPPER_PATH), *[str(UNIT_ROOT / name) for name in UNITS]}
    if set(receipt["newFiles"]) != allowed:
        raise RuntimeError("Installation recovery ownership mismatch")
    for name, expected in receipt["newFiles"].items():
        target = safe(Path(name))
        old = receipt["oldFiles"].get(name)
        old_hash = hashlib.sha256(base64.b64decode(old)).hexdigest() if old else None
        if target.exists() and sha(target) not in (expected, old_hash):
            raise RuntimeError("Installation recovery found externally changed files")
    current = ROOT / "current"
    if current.is_symlink():
        if os.readlink(current) not in (receipt["oldCurrent"], receipt["newCurrent"]):
            raise RuntimeError("Installation recovery found an unknown active link")
    elif current.exists():
        raise RuntimeError("Installation recovery active path is not owned")
    if MANIFEST.exists() and json.loads(safe(MANIFEST).read_text()) not in (receipt["previousManifest"], receipt["nextManifest"]):
        raise RuntimeError("Installation recovery manifest changed")
    for name, expected in receipt["newFiles"].items():
        pending_file = safe(Path(name).with_name(Path(name).name + ".bb-storage-next"))
        if pending_file.exists():
            if sha(pending_file) != expected:
                raise RuntimeError("Pending installation file changed")
            pending_file.unlink()
    pending_manifest = safe(ROOT / "installation.next.json")
    if pending_manifest.exists():
        if json.loads(pending_manifest.read_text()) != receipt["nextManifest"]:
            raise RuntimeError("Pending installation manifest changed")
        pending_manifest.unlink()
    pending_link = ROOT / "current.next"
    if pending_link.is_symlink():
        if os.readlink(pending_link) != receipt["newCurrent"]:
            raise RuntimeError("Pending installation link changed")
        pending_link.unlink()
    elif pending_link.exists():
        raise RuntimeError("Pending installation link is unowned")
    for name in receipt["newFiles"]:
        target = Path(name)
        if name in receipt["oldFiles"]:
            replace_owned(target, base64.b64decode(receipt["oldFiles"][name]), receipt["oldModes"][name])
        elif target.exists():
            target.unlink()
    if receipt["oldCurrent"]:
        link = ROOT / ("current.recover-" + str(os.getpid()))
        os.symlink(receipt["oldCurrent"], link)
        os.replace(link, current)
    elif current.is_symlink():
        current.unlink()
    if receipt["previousManifest"]:
        replace_owned(MANIFEST, json.dumps(receipt["previousManifest"], sort_keys=True, indent=2).encode())
    elif MANIFEST.exists():
        MANIFEST.unlink()
    run(["systemctl", "daemon-reload"])
    for parent in {Path(name).parent for name in receipt["newFiles"]} | {ROOT}:
        if parent.exists():
            sync_directory(parent)
    pending.unlink()
    sync_directory(ROOT)


def run(args):
    result = subprocess.run(args, capture_output=True, text=True, check=False, timeout=120)
    if result.returncode:
        raise RuntimeError("Installation command failed: " + args[0])
    return result.stdout.strip()


def install():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive")
    parser.add_argument("sha256")
    args = parser.parse_args()
    archive = safe(Path(args.archive))
    if sha(archive) != args.sha256:
        raise RuntimeError("Package archive digest mismatch")
    safe(ROOT)
    ROOT.mkdir(parents=True, exist_ok=True, mode=0o755)
    recover_installation()
    safe(MANIFEST)
    previous = json.loads(MANIFEST.read_text()) if MANIFEST.exists() else None
    destination = ROOT / "releases" / args.sha256
    safe(destination.parent).mkdir(parents=True, exist_ok=True, mode=0o755)
    staging = None
    if not destination.exists():
        staging = ROOT / ("package.pending-" + os.urandom(8).hex())
        staging.mkdir(mode=0o700)
        with tarfile.open(archive, "r:gz") as package:
            for entry in package.getmembers():
                path = Path(entry.name)
                if path.is_absolute() or ".." in path.parts or not (entry.isfile() or entry.isdir()):
                    raise RuntimeError("Unsafe package member")
            for entry in package.getmembers():
                target = safe(staging / entry.name)
                if entry.isdir():
                    target.mkdir(parents=True, exist_ok=True, mode=0o755)
                else:
                    target.parent.mkdir(parents=True, exist_ok=True, mode=0o755)
                    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
                    with os.fdopen(fd, "wb") as output, package.extractfile(entry) as source:
                        shutil.copyfileobj(source, output)
                        output.flush()
                        os.fsync(output.fileno())
    source = staging or destination
    manifest = json.loads((source / "package-manifest.json").read_text())
    if manifest.get("schemaVersion") != "bb-storage-package/v1":
        raise RuntimeError("Unrecognized installation package")
    for relative, expected in manifest["files"].items():
        if Path(relative).is_absolute() or ".." in Path(relative).parts:
            raise RuntimeError("Unsafe manifest path")
        target = safe(source / relative)
        if sha(target) != expected:
            raise RuntimeError("Unsealed package file")
    if staging:
        for directory, _, _ in os.walk(staging, topdown=False):
            sync_directory(directory)
        os.rename(staging, destination)
        sync_directory(destination.parent)
    replacements = {CONFIG: (destination / "policy.json").read_bytes(), WRAPPER_PATH: WRAPPER.encode()}
    for name in UNITS:
        replacements[UNIT_ROOT / name] = (destination / name).read_bytes()
    old = {}
    old_modes = {}
    for path in replacements:
        safe(path)
        if path.exists():
            if not previous or previous["installedFiles"].get(str(path)) != sha(path):
                raise RuntimeError("Unowned or externally changed installation target")
            old[str(path)] = base64.b64encode(path.read_bytes()).decode()
            old_modes[str(path)] = path.stat().st_mode & 0o777
    current = ROOT / "current"
    old_current = os.readlink(current) if current.is_symlink() else None
    if current.is_symlink() and not current.exists():
        raise RuntimeError("Active package target is missing")
    if current.exists() and not current.is_symlink():
        raise RuntimeError("Unowned active package path")
    if old_current and Path(old_current).parent != ROOT / "releases":
        raise RuntimeError("Active package escaped release root")
    runtime = ROOT / "runtime"
    safe(runtime)
    runtime.mkdir(exist_ok=True)
    node = runtime / "node"
    safe(node)
    if not node.exists():
        candidate = runtime / "node.pending"
        safe(candidate)
        image = run(["docker", "inspect", "--format", "{{.Image}}", "gantt-bb-backend"])
        source_hash = run(["docker", "exec", "gantt-bb-backend", "sha256sum", "/usr/local/bin/node"]).split()[0]
        if not candidate.exists():
            run(["docker", "cp", "gantt-bb-backend:/usr/local/bin/node", str(candidate)])
        if sha(candidate) != source_hash:
            raise RuntimeError("Unmodified Node runtime extraction proof failed")
        os.chmod(candidate, 0o755)
        version = run([str(candidate), "--version"])
        provenance = {"sourceImageId": image, "binarySha256": source_hash, "version": version}
        provenance_path = safe(runtime / "provenance.json")
        if provenance_path.exists():
            if json.loads(provenance_path.read_text()) != provenance:
                raise RuntimeError("Pending runtime provenance changed")
        else:
            write_new(provenance_path, json.dumps(provenance).encode())
        os.rename(candidate, node)
        sync_directory(runtime)
    provenance = json.loads(safe(runtime / "provenance.json").read_text())
    if sha(node) != provenance["binarySha256"]:
        raise RuntimeError("Installed runtime identity changed")
    run([str(node), "--check", str(destination / "release_retention.mjs")])
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    receipt = ROOT / "installations" / (stamp + "-" + args.sha256[:12] + "-" + os.urandom(4).hex())
    receipt.mkdir(parents=True, mode=0o700)
    installed = {str(path): hashlib.sha256(data).hexdigest() for path, data in replacements.items()}
    value = {"schemaVersion": "bb-storage-installation/v1", "packageSha256": args.sha256, "sourceManifest": manifest, "installedFiles": installed, "rollbackPath": str(receipt / "rollback.json"), "installedAt": stamp}
    write_new(receipt / "rollback.json", json.dumps({"oldCurrent": old_current, "newCurrent": str(destination), "previousManifest": previous, "nextManifest": value, "oldFiles": old, "oldModes": old_modes, "newFiles": installed}, sort_keys=True, indent=2).encode())
    sync_directory(receipt.parent)
    sync_directory(ROOT)
    write_new(ROOT / "install.pending.json", json.dumps({"receipt": str(receipt / "rollback.json")}).encode())
    try:
        for path, data in replacements.items():
            temporary = path.with_name(path.name + ".bb-storage-next")
            write_new(temporary, data, 0o755 if path.name == "bb-storage-policy" else 0o644 if path.name in UNITS else 0o600)
            os.replace(temporary, path)
        link = ROOT / "current.next"
        if link.exists() or link.is_symlink():
            raise RuntimeError("Pending active link must be recovered explicitly")
        os.symlink(str(destination), link)
        os.replace(link, current)
        run(["systemd-analyze", "verify", *[str(UNIT_ROOT / name) for name in UNITS]])
        temporary = ROOT / "installation.next.json"
        write_new(temporary, json.dumps(value, sort_keys=True, indent=2).encode())
        os.replace(temporary, MANIFEST)
        run(["systemctl", "daemon-reload"])
        for parent in {path.parent for path in replacements} | {ROOT}:
            sync_directory(parent)
        (ROOT / "install.pending.json").unlink()
        sync_directory(ROOT)
        print(json.dumps({"result": "installed_not_enabled", "packageSha256": args.sha256, "rollbackPath": str(receipt / "rollback.json")}))
    except Exception:
        recover_installation()
        raise


def main():
    safe(ROOT)
    ROOT.mkdir(parents=True, exist_ok=True, mode=0o755)
    lock = os.open(ROOT / "install.lock", os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        install()
    finally:
        os.close(lock)


if __name__ == "__main__":
    main()
