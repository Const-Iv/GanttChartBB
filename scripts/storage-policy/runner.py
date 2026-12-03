#!/usr/bin/env python3
"""Bounded, profile-owned server backups and maintenance; no third-party packages."""

import argparse
import contextlib
import datetime as dt
import decimal
import fcntl
import hashlib
import json
import os
from pathlib import Path
import pwd
import re
import sqlite3
import stat
import subprocess
import sys
import tempfile
import uuid


GIB = 1024 ** 3
POLICY_SCHEMA = "bb-storage-policy/v1"
BACKUP_SCHEMA = "bb-storage-backup/v1"


class PolicyError(RuntimeError):
    pass


def utcnow():
    return dt.datetime.now(dt.timezone.utc).isoformat()


def emit(event, **values):
    print(json.dumps({"event": event, "at": utcnow(), **values}, sort_keys=True), flush=True)


def checked_path(value, root=None, must_exist=True):
    path = Path(value)
    if not path.is_absolute() or ".." in path.parts:
        raise PolicyError("An absolute, normalized path is required")
    for entry in [path, *path.parents]:
        if entry.is_symlink():
            raise PolicyError("Symlink in managed data path")
    if root is not None and (path == Path(root) or Path(root) not in path.parents):
        raise PolicyError("Path escaped its registered root")
    if must_exist and not path.exists():
        raise PolicyError("Required managed path is missing")
    return path


def file_stamp(path):
    s = checked_path(path).stat()
    if not stat.S_ISREG(s.st_mode):
        raise PolicyError("Expected a regular managed file")
    return [s.st_dev, s.st_ino, s.st_size, s.st_mtime_ns]


def digest(path):
    before = file_stamp(path)
    h = hashlib.sha256()
    with open(path, "rb") as source:
        for chunk in iter(lambda: source.read(4 * 1024 * 1024), b""):
            h.update(chunk)
    if file_stamp(path) != before:
        raise PolicyError("File changed during verification")
    return h.hexdigest()


def sync_directory(path):
    fd = os.open(checked_path(path), os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def publish_archive(partial, target):
    """Publish a durable, verified inode without replacing any existing name."""
    file_stamp(partial)
    fd = os.open(partial, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)
    os.link(partial, target, follow_symlinks=False)
    partial.unlink()
    sync_directory(target.parent)
    if partial.parent != target.parent:
        sync_directory(partial.parent)


def read_json(path):
    return json.loads(checked_path(path).read_text())


def atomic_json(path, value):
    path = checked_path(path, must_exist=False)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    checked_path(path.parent)
    temporary = path.with_name(path.name + ".next-" + uuid.uuid4().hex)
    try:
        fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "w") as stream:
            json.dump(value, stream, sort_keys=True, indent=2)
            stream.flush()
            os.fsync(stream.fileno())
        if path.exists():
            previous = path.with_suffix(path.suffix + ".previous")
            checked_path(previous, must_exist=False)
            previous_pending = previous.with_name(previous.name + ".next-" + uuid.uuid4().hex)
            os.link(path, previous_pending, follow_symlinks=False)
            os.replace(previous_pending, previous)
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if temporary.exists():
            temporary.unlink()


@contextlib.contextmanager
def file_lock(path):
    path = checked_path(path, must_exist=False)
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
    try:
        try:
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as error:
            raise PolicyError("Another operation holds the maintenance lock") from error
        yield
    finally:
        os.close(fd)


@contextlib.contextmanager
def project_lock(profile):
    """Speak GanttBB's existing production.lock protocol; never reclaim a lock."""
    directory = profile.get("production_lock")
    if not directory:
        with file_lock(profile["deploy_lock"]):
            yield
        return
    directory = checked_path(directory, must_exist=False)
    if not directory.parent.is_dir():
        raise PolicyError("Project-owned lock directory is missing")
    try:
        directory.mkdir(mode=0o700)
    except FileExistsError as error:
        raise PolicyError("Project production lock is occupied; no automatic takeover") from error
    metadata = directory / "metadata.json"
    value = {"operationId": "storage-" + uuid.uuid4().hex, "command": "storage-policy:backup", "startedAt": utcnow(), "pid": os.getpid()}
    encoded = json.dumps(value, sort_keys=True, separators=(",", ":")).encode() + b"\n"
    created = False
    try:
        fd = os.open(metadata, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
        with os.fdopen(fd, "wb") as stream:
            stream.write(encoded)
            stream.flush()
            os.fsync(stream.fileno())
        created = True
        owner = profile.get("lock_owner")
        if owner and os.geteuid() == 0:
            user = pwd.getpwnam(owner)
            os.chown(metadata, user.pw_uid, user.pw_gid)
            os.chown(directory, user.pw_uid, user.pw_gid)
        yield
    finally:
        if created:
            if metadata.is_symlink() or metadata.read_bytes() != encoded:
                raise PolicyError("Project lock ownership changed; manual recovery required")
            metadata.unlink()
            directory.rmdir()


def command(args, stdin=None, timeout=1200):
    try:
        result = subprocess.run(args, stdin=stdin, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout, check=False)
    except (OSError, subprocess.TimeoutExpired) as error:
        raise PolicyError("Required maintenance command failed or timed out") from error
    if result.returncode:
        # PostgreSQL diagnostics can contain connection details. Do not log them.
        raise PolicyError("Maintenance command failed (exit %s)" % result.returncode)
    return result.stdout


def sqlite_summary(connection):
    connection.execute("BEGIN")
    try:
        projects = connection.execute("SELECT * FROM projects ORDER BY id").fetchall()
        ids = [row[0] for row in connection.execute("SELECT id FROM projects ORDER BY id")]
        tasks = hashlib.sha256()
        for row in connection.execute("SELECT * FROM tasks ORDER BY project_id,id"):
            tasks.update(json.dumps(row, ensure_ascii=False, separators=(",", ":")).encode() + b"\n")
        saved = connection.execute("SELECT id,project_id,name,created_at,is_pinned,pinned_at FROM saved_states ORDER BY project_id,id").fetchall()
        return {
            "projectIds": ids,
            "projectsSha256": hashlib.sha256(json.dumps(projects, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest(),
            "tasksSha256": tasks.hexdigest(),
            "savedMetadataSha256": hashlib.sha256(json.dumps(saved, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest(),
        }
    finally:
        connection.rollback()


def parse_size(value):
    # Buildx JSON uses raw byte strings; pretty output includes a unit suffix.
    if type(value) is int and value >= 0:
        return value
    if re.fullmatch(r"\d+", str(value)):
        return int(value)
    match = re.fullmatch(r"\s*([\d.]+)\s*(B|kB|MB|GB|TB|KiB|MiB|GiB)\s*", str(value))
    if not match:
        raise PolicyError("Unknown Docker cache size format")
    factors = {"B": 1, "kB": 1000, "MB": 1000 ** 2, "GB": 1000 ** 3, "TB": 1000 ** 4, "KiB": 1024, "MiB": 1024 ** 2, "GiB": GIB}
    return int(decimal.Decimal(match[1]) * factors[match[2]])


class Policy:
    def __init__(self, config):
        if config.get("schemaVersion") != POLICY_SCHEMA:
            raise PolicyError("Unsupported storage policy")
        self.config = config
        self.root = checked_path(config["state_root"], must_exist=False)
        self.root.mkdir(parents=True, exist_ok=True, mode=0o700)
        if self.root.stat().st_uid != os.geteuid() or self.root.stat().st_mode & 0o077:
            raise PolicyError("Policy state must be owned by the operator and private")
        self.minimum = config["minimum_free_bytes"]
        if self.minimum < 10_000_000_000 or config.get("keep_backups") != 2 or config.get("cache_max_bytes") != 1_000_000_000:
            raise PolicyError("Policy cannot weaken the approved reserve or backup count")
        self.profiles = config["profiles"]
        if len({p["name"] for p in self.profiles}) != len(self.profiles):
            raise PolicyError("Duplicate application profile")
        for profile in self.profiles:
            if not re.fullmatch(r"[a-z][a-z0-9_-]*", profile["name"]):
                raise PolicyError("Invalid application identity")
            checked_path(profile["backup_dir"])
            if profile["kind"] not in ("sqlite", "postgres"):
                raise PolicyError("Unknown database kind")

    def available(self):
        paths = [self.config["disk_path"], self.root, *[p["backup_dir"] for p in self.profiles]]
        return min(os.statvfs(path).f_bavail * os.statvfs(path).f_frsize for path in paths)

    def require_space(self, additional=0):
        free = self.available()
        if free - additional < self.minimum:
            raise PolicyError("DISK_LOW: free=%s required_reserve=%s additional=%s" % (free, self.minimum, additional))
        return free

    def profile(self, name):
        for profile in self.profiles:
            if profile["name"] == name:
                return profile
        raise PolicyError("Application is not registered")

    def ledger_path(self, profile):
        return self.root / (profile["name"] + "-backups.json")

    def ledger(self, profile):
        path = self.ledger_path(profile)
        if not path.exists():
            raise PolicyError("Backup profile has not been explicitly enrolled")
        data = read_json(path)
        if data.get("schemaVersion") != BACKUP_SCHEMA or data.get("profile") != profile["name"]:
            raise PolicyError("Backup ownership ledger identity mismatch")
        return data

    def container(self, profile):
        value = json.loads(command(["docker", "inspect", profile["container"]]))[0]
        labels = value["Config"].get("Labels") or {}
        if labels.get("com.docker.compose.project") != profile["compose_project"] or not value["State"]["Running"]:
            raise PolicyError("Database container ownership or running state changed")
        mount = next((m for m in value["Mounts"] if m.get("Name") == profile["volume"]), None)
        if not mount or mount["Destination"] != profile["mount_destination"]:
            raise PolicyError("Database volume identity mismatch")
        if profile["kind"] == "sqlite" and str(checked_path(profile["database_path"])) != mount["Source"] + "/gantt-bb.sqlite":
            raise PolicyError("SQLite path is not the active database volume")
        return {"containerId": value["Id"], "imageId": value["Image"], "volume": profile["volume"]}

    def verify_backup(self, profile, path):
        path = checked_path(path, root=profile["backup_dir"])
        file_stamp(path)
        if profile["kind"] == "sqlite":
            connection = sqlite3.connect("file:" + str(path) + "?mode=ro", uri=True)
            try:
                if connection.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise PolicyError("SQLite backup integrity failed")
                summary = sqlite_summary(connection)
            finally:
                connection.close()
        else:
            with path.open("rb") as stream:
                command(["docker", "exec", "-i", profile["container"], "timeout", "900", "pg_restore", "--exit-on-error", "--file=/dev/null"], stdin=stream)
            summary = {"database": profile["database"], "archiveValidated": True}
        return {"path": str(path), "sha256": digest(path), "bytes": path.stat().st_size, "verifiedAt": utcnow(), "summary": summary}

    def enroll(self, name, paths):
        profile = self.profile(name)
        with file_lock(self.root / "maintenance.lock"), project_lock(profile):
            if self.ledger_path(profile).exists():
                raise PolicyError("Existing enrollment cannot be silently replaced")
            if len(paths) > 2 or len(set(paths)) != len(paths):
                raise PolicyError("Enrollment accepts at most two exact paths")
            identity = self.container(profile)
            backups = []
            for path in paths:
                entry = self.verify_backup(profile, path)
                entry["createdAt"] = dt.datetime.fromtimestamp(Path(path).stat().st_mtime, dt.timezone.utc).isoformat()
                backups.append(entry)
            if self.container(profile) != identity:
                raise PolicyError("Container changed during enrollment")
            backups.sort(key=lambda b: b["createdAt"], reverse=True)
            atomic_json(self.ledger_path(profile), {"schemaVersion": BACKUP_SCHEMA, "profile": name, "backups": backups, "lastBackupAt": None})
            emit("ENROLLED", profile=name, backups=len(backups))

    def checked_entry(self, profile, entry):
        path = checked_path(entry["path"], root=profile["backup_dir"])
        expected_suffix = ".sqlite" if profile["kind"] == "sqlite" else ".pgdump"
        if path.suffix != expected_suffix or (profile.get("database_path") and str(path) == profile["database_path"]):
            raise PolicyError("Backup path is not a registered archive")
        if path.stat().st_size != entry["bytes"] or digest(path) != entry["sha256"]:
            raise PolicyError("Verified backup content changed; rotation stopped")
        return path

    def rotate(self, profile, ledger):
        backups = ledger["backups"]
        if len({entry["path"] for entry in backups}) != len(backups):
            raise PolicyError("Duplicate path in backup ledger")
        backups.sort(key=lambda b: b["createdAt"], reverse=True)
        for entry in backups[:2]:
            self.checked_entry(profile, entry)
        if len(backups) <= 2:
            return
        planned = [entry["path"] for entry in backups[2:]]
        recovery = ledger.get("rotationDeletePaths") == planned
        paths = []
        for entry in backups[2:]:
            path = checked_path(entry["path"], root=profile["backup_dir"], must_exist=False)
            if path.exists():
                paths.append(self.checked_entry(profile, entry))
            elif not recovery:
                raise PolicyError("Unexplained missing archive; rotation stopped")
        ledger["rotationDeletePaths"] = planned
        atomic_json(self.ledger_path(profile), ledger)
        for path in paths:
            path.unlink()
            if path.exists():
                raise PolicyError("Backup deletion read-back failed")
        sync_directory(Path(profile["backup_dir"]))
        ledger["backups"] = backups[:2]
        ledger.pop("rotationDeletePaths", None)
        atomic_json(self.ledger_path(profile), ledger)

    def recover_attempt(self, profile, ledger):
        path = self.root / (profile["name"] + "-attempt.json")
        if not path.exists():
            return ledger
        attempt = read_json(path)
        if attempt.get("stage") in ("complete", "aborted"):
            return ledger
        partial_root = self.root / "staging" if attempt.get("privateStaging") else Path(profile["backup_dir"])
        partial = checked_path(attempt["partial"], root=partial_root, must_exist=False)
        target = checked_path(attempt["target"], root=profile["backup_dir"], must_exist=False)
        if target.exists():
            entry = attempt.get("verifiedEntry")
            if not entry or entry["path"] != str(target):
                raise PolicyError("Unknown write outcome; unverified final archive retained")
            if target.stat().st_ino != attempt["partialInode"]:
                raise PolicyError("Final archive inode is not the captured owned file")
            self.checked_entry(profile, entry)
            if partial.exists():
                if partial.stat().st_ino != attempt["partialInode"]:
                    raise PolicyError("Partial archive ownership changed")
                partial.unlink()
                sync_directory(partial.parent)
            sync_directory(target.parent)
            if not any(item["path"] == entry["path"] for item in ledger["backups"]):
                ledger["backups"].insert(0, entry)
            ledger["lastBackupAt"] = entry["createdAt"]
            self.rotate(profile, ledger)
            atomic_json(self.ledger_path(profile), ledger)
        elif partial.exists():
            if partial.stat().st_ino != attempt["partialInode"]:
                raise PolicyError("Partial archive ownership changed")
            partial.unlink()
        attempt["stage"] = "complete" if target.exists() else "aborted"
        atomic_json(path, attempt)
        return ledger

    def capture_sqlite(self, profile, partial):
        source = sqlite3.connect("file:" + str(checked_path(profile["database_path"])) + "?mode=ro", uri=True, timeout=30)
        destination = sqlite3.connect(partial)
        try:
            before = {"projectIds": [row[0] for row in source.execute("SELECT id FROM projects ORDER BY id")]}
            source.backup(destination, pages=256, progress=lambda *_: self.require_space(), sleep=0.05)
        finally:
            destination.close()
            source.close()
        return before

    def capture_postgres(self, profile, partial):
        args = ["docker", "exec", profile["container"], "timeout", "900", "pg_dump", "--lock-wait-timeout=15s", "--no-password", "-U", profile["user"], "-d", profile["database"], "-Fc"]
        with tempfile.TemporaryFile() as errors, partial.open("wb") as output:
            process = subprocess.Popen(args, stdout=subprocess.PIPE, stderr=errors)
            try:
                while True:
                    chunk = process.stdout.read(1024 * 1024)
                    if not chunk:
                        break
                    self.require_space(len(chunk))
                    output.write(chunk)
                output.flush()
                os.fsync(output.fileno())
                if process.wait(timeout=30):
                    raise PolicyError("PostgreSQL snapshot failed; previous copies retained")
            finally:
                process.stdout.close()
                if process.poll() is None:
                    process.terminate()
                    try:
                        process.wait(timeout=10)
                    except subprocess.TimeoutExpired:
                        process.kill()
                        process.wait()

    def backup(self, name, force=False):
        profile = self.profile(name)
        with file_lock(self.root / "maintenance.lock"), project_lock(profile):
            identity = self.container(profile)
            ledger = self.ledger(profile)
            if len(ledger["backups"]) > 2:
                self.rotate(profile, ledger)
            ledger = self.recover_attempt(profile, ledger)
            for old in ledger["backups"]:
                self.checked_entry(profile, old)
            if not force and ledger.get("lastBackupAt") and ledger["lastBackupAt"][:10] == utcnow()[:10]:
                emit("BACKUP_ALREADY_CURRENT", profile=name)
                return
            self.require_space()
            suffix = ".sqlite" if profile["kind"] == "sqlite" else ".pgdump"
            identifier = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + uuid.uuid4().hex[:8]
            target = checked_path(str(Path(profile["backup_dir"]) / ("storage-policy-" + name + "-" + identifier + suffix)), root=profile["backup_dir"], must_exist=False)
            staging = checked_path(self.root / "staging", must_exist=False)
            staging.mkdir(mode=0o700, exist_ok=True)
            if staging.stat().st_mode & 0o077 or staging.stat().st_uid != os.geteuid():
                raise PolicyError("Private staging directory ownership changed")
            if staging.stat().st_dev != target.parent.stat().st_dev:
                raise PolicyError("Backup staging and final archive must share a filesystem")
            partial = staging / (target.stem + ".partial" + suffix)
            fd = os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
            os.close(fd)
            partial_identity = partial.stat().st_ino
            attempt_path = self.root / (name + "-attempt.json")
            attempt = {"stage": "capturing", "partial": str(partial), "target": str(target), "partialInode": partial_identity, "privateStaging": True, "startedAt": utcnow()}
            atomic_json(attempt_path, attempt)
            emit("BACKUP_STARTED", profile=name)
            try:
                summary = self.capture_sqlite(profile, partial) if profile["kind"] == "sqlite" else self.capture_postgres(profile, partial)
                self.require_space()
                entry = self.verify_backup({**profile, "backup_dir": str(staging)}, partial)
                if profile["kind"] == "sqlite" and not set(summary["projectIds"]).issubset(entry["summary"]["projectIds"]):
                    raise PolicyError("SQLite copy is missing source projects")
                if self.container(profile) != identity:
                    raise PolicyError("Database container changed while copying")
                entry.update({"path": str(target), "createdAt": utcnow(), "sourceIdentity": identity})
                attempt.update({"stage": "verified", "verifiedEntry": entry})
                atomic_json(attempt_path, attempt)
                publish_archive(partial, target)
                ledger["backups"].insert(0, entry)
                ledger["lastBackupAt"] = entry["createdAt"]
                self.rotate(profile, ledger)
                atomic_json(self.ledger_path(profile), ledger)
                attempt["stage"] = "complete"
                atomic_json(attempt_path, attempt)
                emit("BACKUP_VERIFIED", profile=name, bytes=entry["bytes"], retained=len(ledger["backups"]))
            finally:
                if partial.exists() and not partial.is_symlink() and partial.stat().st_ino == partial_identity:
                    partial.unlink()

    def cache(self):
        with file_lock(self.root / "maintenance.lock"):
            rows = [json.loads(line) for line in command(["docker", "buildx", "du", "--format", "json"]).decode().splitlines() if line.startswith("{")]
            total = sum(parse_size(row["Size"]) for row in rows)
            selected = [row for row in rows if row.get("Reclaimable")]
            if total <= self.config["cache_max_bytes"] or not selected:
                atomic_json(self.root / "cache-status.json", {"checkedAt": utcnow(), "bytes": total, "reclaimableBytes": sum(parse_size(row["Size"]) for row in selected), "maximumBytes": self.config["cache_max_bytes"]})
                emit("CACHE_CHECKED", bytes=total, protected=not selected and total > self.config["cache_max_bytes"])
                return
            ids = sorted(row["ID"] for row in selected)
            if not all(re.fullmatch(r"[a-z0-9]+", key) for key in ids):
                raise PolicyError("Unexpected cache identity")
            atomic_json(self.root / "cache-plan.json", {"at": utcnow(), "ids": ids, "bytesBefore": total})
            selector = "id~=^(" + "|".join(ids) + ")$"
            command(["docker", "buildx", "prune", "--all", "--force", "--filter", selector, "--reserved-space", "0", "--max-used-space", str(self.config["cache_max_bytes"]), "--min-free-space", str(self.minimum)])
            after = [json.loads(line) for line in command(["docker", "buildx", "du", "--format", "json"]).decode().splitlines() if line.startswith("{")]
            remaining = sum(parse_size(row["Size"]) for row in after)
            reclaimable = sum(parse_size(row["Size"]) for row in after if row.get("Reclaimable"))
            atomic_json(self.root / "cache-status.json", {"checkedAt": utcnow(), "bytes": remaining, "reclaimableBytes": reclaimable, "maximumBytes": self.config["cache_max_bytes"]})
            emit("CACHE_PRUNED", bytesBefore=total, bytesAfter=remaining, reclaimableBytes=reclaimable)
            if reclaimable > self.config["cache_max_bytes"]:
                raise PolicyError("CACHE_ATTENTION: reclaimable cache still exceeds the limit")

    def version_sources(self, profile, enroll=False):
        """Rotate only explicitly registered previous-current source directories."""
        versions = profile.get("versions")
        if not versions:
            return
        if versions["kind"] == "gantt":
            with file_lock(self.root / "maintenance.lock"):
                command([self.config["node_path"], self.config["release_retention_script"], self.config["config_path"]])
            return
        if versions["kind"] != "previous-current":
            return
        ledger_path = self.root / (profile["name"] + "-versions.json")
        with file_lock(self.root / "maintenance.lock"), file_lock(profile["deploy_lock"]):
            root = checked_path(versions["root"])
            current = checked_path(versions["current"])
            if root == current or root in current.parents:
                raise PolicyError("Live source must not be inside version deletion root")
            registered = read_json(ledger_path) if ledger_path.exists() else {"profile": profile["name"], "previousSources": []}
            if registered.get("profile") != profile["name"]:
                raise PolicyError("Version ownership identity mismatch")
            known = {item["path"] for item in registered["previousSources"]}
            candidates = versions.get("adopt", []) if enroll else []
            pending = self.root / (profile["name"] + "-deploy.json")
            if not enroll and pending.exists() and read_json(pending).get("stage") == "prepared":
                attempt = read_json(pending)
                candidates = [str(p) for p in root.iterdir() if p.name not in attempt["sourceNamesBefore"]]
            for candidate in candidates:
                folder = checked_path(candidate, root=root)
                if str(folder) in known:
                    continue
                match = re.fullmatch(r"(\d{8})-[0-9a-f]{7,40}-r(\d+)-previous-current", folder.name)
                if not match:
                    raise PolicyError("Unrecognized previous-current artifact; retained")
                files = self.source_inventory(folder)
                registered["previousSources"].append({"path": str(folder), "order": [int(match[1]), int(match[2])], "files": files})
                known.add(str(folder))
            registered["previousSources"].sort(key=lambda entry: entry["order"], reverse=True)
            entries = registered["previousSources"]
            retirement = registered.get("retirementPaths")
            for index, entry in enumerate(entries):
                folder = checked_path(entry["path"], root=root, must_exist=False)
                if index == 0:
                    if not folder.is_dir() or self.source_inventory(folder) != entry["files"]:
                        raise PolicyError("Retained previous source drifted")
                elif retirement and entry["path"] in retirement:
                    remaining = self.source_inventory(folder) if folder.exists() else {}
                    if any(entry["files"].get(name) != value for name, value in remaining.items()):
                        raise PolicyError("Interrupted source retirement has unknown changes")
                elif not folder.is_dir() or self.source_inventory(folder) != entry["files"]:
                    raise PolicyError("Previous version source drifted; no version removed")
            registered["retirementPaths"] = [entry["path"] for entry in entries[1:]]
            atomic_json(ledger_path, registered)
            mounts = json.loads(command(["docker", "inspect", *command(["docker", "ps", "-aq"]).decode().split()]))
            for entry in entries[1:]:
                folder = checked_path(entry["path"], root=root, must_exist=False)
                if any(str(mount["Source"]) == str(folder) or str(mount["Source"]).startswith(str(folder) + "/") or str(folder).startswith(str(mount["Source"]).rstrip("/") + "/") for container in mounts for mount in container["Mounts"]):
                    raise PolicyError("Previous source is mounted by a container; retained")
                # Exact files only; credentials and unfamiliar additions block the whole batch.
                for relative, expected in entry["files"].items():
                    file = checked_path(str(folder / relative), root=folder, must_exist=False)
                    if file.exists() and digest(file) != expected:
                        raise PolicyError("Version file changed before removal")
                for relative in entry["files"]:
                    file = folder / relative
                    if file.exists():
                        file.unlink()
                for directory, _, _ in os.walk(folder, topdown=False):
                    Path(directory).rmdir()
            registered["previousSources"] = entries[:1]
            registered.pop("retirementPaths", None)
            atomic_json(ledger_path, registered)
            if pending.exists():
                attempt = read_json(pending)
                attempt["stage"] = "complete"
                atomic_json(pending, attempt)
            emit("VERSIONS_RETAINED", profile=profile["name"], current=str(current), previous=[e["path"] for e in entries[:1]])

    @staticmethod
    def source_inventory(root):
        result = {}
        for directory, dirs, names in os.walk(root):
            checked_path(directory)
            for name in dirs:
                checked_path(str(Path(directory) / name))
            for name in names:
                file = checked_path(str(Path(directory) / name))
                if name.startswith(".env") and name not in (".env.example", ".env.template") or name.endswith((".pem", ".key", ".environment")):
                    raise PolicyError("Credential file blocks automatic source rotation")
                result[str(file.relative_to(root))] = digest(file)
        return result

    def version_images(self, profile):
        versions = profile.get("versions") or {}
        names = versions.get("containers", [])
        if not names:
            return
        with file_lock(self.root / "maintenance.lock"), file_lock(profile["deploy_lock"]):
            containers = json.loads(command(["docker", "inspect", *names]))
            if {c["Name"].lstrip("/") for c in containers} != set(names):
                raise PolicyError("Version container identities changed")
            images = sorted({c["Image"] for c in containers})
            for container in containers:
                repo = container["Config"]["Image"].split("@", 1)[0].split(":", 1)[0]
                if repo not in versions["repositories"]:
                    raise PolicyError("Version image repository is not registered")
            path = self.root / (profile["name"] + "-images.json")
            ledger = read_json(path) if path.exists() else {"profile": profile["name"], "versions": [], "pendingImages": []}
            if ledger.get("profile") != profile["name"]:
                raise PolicyError("Image ownership ledger mismatch")
            if not ledger["versions"] and versions.get("adopt_previous_images"):
                prior = versions["adopt_previous_images"]
                for image in prior:
                    if json.loads(command(["docker", "image", "inspect", image]))[0]["Id"] != image:
                        raise PolicyError("Previous image identity mismatch")
                ledger["versions"].append({"images": sorted(prior), "capturedAt": "adopted-previous"})
            if not ledger["versions"] or ledger["versions"][0]["images"] != images:
                ledger["versions"].insert(0, {"images": images, "capturedAt": utcnow()})
            retained = {image for version in ledger["versions"][:2] for image in version["images"]}
            for image in retained:
                if json.loads(command(["docker", "image", "inspect", image]))[0]["Id"] != image:
                    raise PolicyError("A retained version image is unavailable")
            retired = {image for version in ledger["versions"][2:] for image in version["images"]}
            ledger["pendingImages"] = sorted((set(ledger["pendingImages"]) | retired) - retained)
            ledger["versions"] = ledger["versions"][:2]
            atomic_json(path, ledger)
            pending = []
            for image in ledger["pendingImages"]:
                if not re.fullmatch(r"sha256:[0-9a-f]{64}", image):
                    raise PolicyError("Invalid owned image identity")
                present = subprocess.run(["docker", "image", "inspect", image], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False)
                if present.returncode:
                    continue
                if command(["docker", "ps", "-aq", "--filter", "ancestor=" + image]).strip():
                    pending.append(image)
                    continue
                command(["docker", "image", "rm", "--", image])
            ledger["pendingImages"] = pending
            atomic_json(path, ledger)
            emit("VERSION_IMAGES_RETAINED", profile=profile["name"], versions=len(ledger["versions"]), protectedInUse=len(pending))

    def before_deploy(self, name, backup):
        profile = self.profile(name)
        pending = self.root / (name + "-deploy.json")
        if pending.exists() and read_json(pending).get("stage") != "complete":
            raise PolicyError("An earlier deployment must be reconciled with versions before retry")
        self.require_space()
        if backup:
            self.backup(name, True)
        self.require_space()
        self.version_images(profile)
        versions = profile.get("versions")
        if versions and versions["kind"] == "previous-current":
            with file_lock(self.root / "maintenance.lock"):
                pending = self.root / (name + "-deploy.json")
                atomic_json(pending, {"stage": "prepared", "sourceNamesBefore": sorted(p.name for p in checked_path(versions["root"]).iterdir()), "preparedAt": utcnow()})
        emit("PREFLIGHT_OK", profile=name, minimumFreeBytes=self.minimum)

    def post_deploy(self, name):
        profile = self.profile(name)
        self.version_sources(profile)
        self.version_images(profile)
        self.cache()
        self.check()

    def maintain(self):
        failures = []
        for operation, action in [("cache", self.cache), ("disk", self.check)]:
            try:
                action()
            except PolicyError as error:
                emit("MAINTENANCE_ATTENTION", operation=operation, reason=str(error))
                failures.append(operation)
        if failures:
            raise PolicyError("Maintenance requires attention: " + ",".join(failures))

    def status(self):
        data = {"schemaVersion": POLICY_SCHEMA, "at": utcnow(), "freeBytes": self.available(), "minimumFreeBytes": self.minimum, "lowSpace": self.available() < self.minimum, "profiles": []}
        cache = self.root / "cache-status.json"
        data["cache"] = read_json(cache) if cache.exists() else None
        data["journalCommand"] = "journalctl -u bb-storage-check.service -u bb-storage-backup.service -u bb-storage-versions.service -u bb-storage-events.service"
        data["schedule"] = self.schedule_status()
        for profile in self.profiles:
            ledger = self.ledger(profile)
            for entry in ledger["backups"]:
                self.checked_entry(profile, entry)
            last = ledger.get("lastBackupAt")
            stale = last is None or (dt.datetime.now(dt.timezone.utc) - dt.datetime.fromisoformat(last)).total_seconds() > 26 * 3600
            data["profiles"].append({"name": profile["name"], "lastBackupAt": last, "stale": stale, "integrityVerifiedAt": utcnow(), "insufficientCopies": len(ledger["backups"]) < 2, "rotationPending": len(ledger["backups"]) > 2, "backups": [{k: entry[k] for k in ("path", "bytes", "createdAt")} for entry in ledger["backups"]]})
        return data

    @staticmethod
    def schedule_status():
        units = ["bb-storage-backup.timer", "bb-storage-check.timer", "bb-storage-backup.service", "bb-storage-check.service", "bb-storage-events.service", "bb-storage-versions.service"]
        properties = "Id,LoadState,UnitFileState,ActiveState,NextElapseUSecRealtime,NextElapseUSecMonotonic,LastTriggerUSec,Result,ExecMainStatus,ExecMainExitTimestamp"
        output = command(["systemctl", "show", *units, "--property=" + properties, "--no-pager"], timeout=15).decode()
        entries = {}
        for block in output.strip().split("\n\n"):
            item = dict(line.split("=", 1) for line in block.splitlines() if "=" in line)
            if item.get("Id") in units:
                entries[item["Id"]] = item
        healthy = all(name in entries and entries[name].get("LoadState") == "loaded" for name in units)
        for name in ["bb-storage-backup.timer", "bb-storage-check.timer", "bb-storage-events.service"]:
            healthy = healthy and entries.get(name, {}).get("ActiveState") == "active" and entries.get(name, {}).get("UnitFileState") == "enabled"
        # A previous check failure must not prevent its own next run from healing.
        for name in ["bb-storage-backup.service"]:
            healthy = healthy and entries.get(name, {}).get("Result") == "success" and entries.get(name, {}).get("ExecMainStatus") == "0"
        return {"healthy": bool(healthy), "units": entries}

    def check(self):
        value = self.status()
        atomic_json(self.root / "status.json", value)
        emit("DISK_LOW" if value["lowSpace"] else "DISK_OK", freeBytes=value["freeBytes"], minimumFreeBytes=self.minimum)
        if value["lowSpace"]:
            raise PolicyError("DISK_LOW: new deployments must not start")
        if any(p["stale"] or p["rotationPending"] or p["insufficientCopies"] for p in value["profiles"]):
            raise PolicyError("BACKUP_ATTENTION: stale copy or pending rotation; inspect status")
        if not value["schedule"]["healthy"]:
            raise PolicyError("SCHEDULE_ATTENTION: inspect enabled timers and service results")


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--config", default="/etc/bb-storage-policy/policy.json")
    parser.add_argument("action", choices=["status", "check", "backup", "daily-backup", "daily-versions", "enroll", "cache", "preflight", "deploy", "recover", "post-deploy", "versions", "maintain", "watch"])
    parser.add_argument("--app")
    parser.add_argument("--force", action="store_true")
    parser.add_argument("--backup", action="store_true")
    parser.add_argument("--adopt", action="append", default=[])
    values = list(sys.argv[1:] if argv is None else argv)
    split = values.index("--") if "--" in values else len(values)
    cmd = values[split + 1:] if split < len(values) else []
    args = parser.parse_args(values[:split])
    try:
        policy = Policy(read_json(args.config))
        exclusive = args.action not in ("status", "watch")
        with file_lock(policy.root / "operation.lock") if exclusive else contextlib.nullcontext():
            if args.action == "status":
                print(json.dumps(policy.status(), sort_keys=True))
            elif args.action == "check":
                policy.check()
            elif args.action == "cache":
                policy.cache()
            elif args.action == "maintain":
                policy.maintain()
            elif args.action == "versions":
                profile = policy.profile(args.app)
                policy.version_sources(profile, enroll=args.force)
                policy.version_images(profile)
            elif args.action == "post-deploy":
                policy.post_deploy(args.app)
            elif args.action == "watch":
                process = subprocess.Popen(["docker", "events", "--filter", "type=image", "--filter", "event=tag", "--filter", "event=load", "--format", "{{json .}}"], stdout=subprocess.PIPE, text=True)
                try:
                    for line in process.stdout:
                        json.loads(line)
                        command(["systemctl", "start", "--no-block", "bb-storage-cache.service"], timeout=15)
                finally:
                    process.stdout.close()
                    process.terminate()
                    process.wait(timeout=10)
            elif args.action == "enroll":
                policy.enroll(args.app, args.adopt)
            elif args.action == "recover":
                profile = policy.profile(args.app)
                with file_lock(policy.root / "maintenance.lock"), project_lock(profile):
                    ledger = policy.recover_attempt(profile, policy.ledger(profile))
                    policy.rotate(profile, ledger)
            elif args.action in ("backup", "daily-backup", "daily-versions"):
                failures = []
                for profile in policy.profiles if args.app is None else [policy.profile(args.app)]:
                    operation = "backup"
                    try:
                        if args.action != "daily-versions":
                            policy.backup(profile["name"], args.force)
                        if args.action != "daily-backup":
                            operation = "versions"
                            policy.version_sources(profile)
                            policy.version_images(profile)
                    except PolicyError as error:
                        emit(operation.upper() + "_FAILED", profile=profile["name"], reason=str(error))
                        failures.append(profile["name"])
                if failures:
                    raise PolicyError(args.action + " failed for profiles: " + ",".join(failures))
            elif args.action in ("preflight", "deploy"):
                policy.before_deploy(args.app, args.backup or args.action == "deploy")
                if args.action == "deploy":
                    if not cmd:
                        raise PolicyError("Deploy requires an explicit command after --")
                    try:
                        subprocess.run(cmd, check=True)
                    except subprocess.CalledProcessError:
                        try:
                            policy.cache()
                        except PolicyError:
                            emit("CACHE_ATTENTION", reason="Cache maintenance failed after an unsuccessful deployment")
                        raise
                    policy.post_deploy(args.app)
            return 0
    except (PolicyError, OSError, sqlite3.Error, json.JSONDecodeError, subprocess.SubprocessError) as error:
        emit("POLICY_FAILED", reason=str(error) if isinstance(error, PolicyError) else type(error).__name__)
        return 1


if __name__ == "__main__":
    sys.exit(main())
