import copy
import importlib.util
import json
from pathlib import Path
import sqlite3
import shutil
from types import SimpleNamespace
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("storage_runner", Path(__file__).with_name("runner.py"))
runner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runner)


class StoragePolicyTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.archives = self.root / "backups"
        self.archives.mkdir()
        self.config = {"schemaVersion": runner.POLICY_SCHEMA, "state_root": str(self.root / "state"), "disk_path": str(self.root), "minimum_free_bytes": 10_000_000_000, "cache_max_bytes": 1_000_000_000, "keep_backups": 2, "profiles": [{"name": "gantt", "kind": "sqlite", "backup_dir": str(self.archives), "database_path": str(self.root / "live.sqlite"), "deploy_lock": str(self.root / "deploy.lock")}]}
        self.policy = runner.Policy(self.config)
        self.profile = self.policy.profile("gantt")

    def tearDown(self):
        self.temp.cleanup()

    def archive(self, name, value, day):
        path = self.archives / (name + ".sqlite")
        path.write_bytes(value)
        return {"path": str(path), "bytes": len(value), "sha256": runner.digest(path), "createdAt": "2026-11-%02dT00:00:00+00:00" % day}

    def ledger(self, entries):
        return {"schemaVersion": runner.BACKUP_SCHEMA, "profile": "gantt", "backups": entries, "lastBackupAt": None}

    def test_rotates_only_oldest_owned_archive_and_preserves_unknown_files(self):
        old = self.archive("old", b"old", 1)
        previous = self.archive("previous", b"previous", 2)
        fresh = self.archive("fresh", b"fresh", 3)
        unknown = self.archives / "owner.sqlite"
        unknown.write_bytes(b"not enrolled")
        ledger = self.ledger([old, previous, fresh])
        self.policy.rotate(self.profile, ledger)
        self.assertFalse(Path(old["path"]).exists())
        self.assertEqual([x["path"] for x in ledger["backups"]], [fresh["path"], previous["path"]])
        self.assertEqual(unknown.read_bytes(), b"not enrolled")

    def test_corrupt_fresh_copy_preserves_every_archive(self):
        entries = [self.archive(str(n), bytes([n]), n) for n in (1, 2, 3)]
        Path(entries[-1]["path"]).write_bytes(b"corrupt")
        with self.assertRaises(runner.PolicyError):
            self.policy.rotate(self.profile, self.ledger(entries))
        self.assertTrue(all(Path(x["path"]).exists() for x in entries))

    def test_changed_previous_copy_blocks_deletion(self):
        entries = [self.archive(str(n), bytes([n]), n) for n in (1, 2, 3)]
        Path(entries[1]["path"]).write_bytes(b"changed")
        with self.assertRaises(runner.PolicyError):
            self.policy.rotate(self.profile, self.ledger(entries))
        self.assertTrue(Path(entries[0]["path"]).exists())

    def test_symlink_is_never_followed_or_deleted(self):
        outside = self.root / "secret.sqlite"
        outside.write_bytes(b"secret")
        link = self.archives / "link.sqlite"
        link.symlink_to(outside)
        with self.assertRaises(runner.PolicyError):
            self.policy.checked_entry(self.profile, {"path": str(link), "bytes": 6, "sha256": "x"})
        self.assertTrue(link.is_symlink())
        self.assertEqual(outside.read_bytes(), b"secret")

    def test_missing_oldest_without_sealed_rotation_is_blocked(self):
        entries = [self.archive(str(n), bytes([n]), n) for n in (1, 2, 3)]
        Path(entries[0]["path"]).unlink()
        with self.assertRaises(runner.PolicyError):
            self.policy.rotate(self.profile, self.ledger(entries))

    def test_interrupted_delete_recovers_from_exact_absence_proof(self):
        entries = [self.archive(str(n), bytes([n]), n) for n in (1, 2, 3)]
        ledger = self.ledger(entries)
        ledger["rotationDeletePaths"] = [entries[0]["path"]]
        Path(entries[0]["path"]).unlink()
        self.policy.rotate(self.profile, ledger)
        self.assertEqual(len(ledger["backups"]), 2)
        self.assertNotIn("rotationDeletePaths", ledger)

    def test_missing_keeper_is_not_treated_as_completed_rotation(self):
        entries = [self.archive(str(n), bytes([n]), n) for n in (1, 2, 3)]
        oldest = Path(entries[0]["path"])
        ledger = self.ledger(entries)
        ledger["rotationDeletePaths"] = [entries[0]["path"]]
        Path(entries[2]["path"]).unlink()
        with self.assertRaises(runner.PolicyError):
            self.policy.rotate(self.profile, ledger)
        self.assertTrue(oldest.exists())

    def test_new_partial_recovery_cannot_delete_a_replaced_file(self):
        partial = self.archives / "capture.partial.sqlite"
        partial.write_bytes(b"a")
        attempt = {"stage": "capturing", "partial": str(partial), "target": str(self.archives / "final.sqlite"), "partialInode": partial.stat().st_ino + 100}
        runner.atomic_json(self.policy.root / "gantt-attempt.json", attempt)
        with self.assertRaises(runner.PolicyError):
            self.policy.recover_attempt(self.profile, self.ledger([]))
        self.assertEqual(partial.read_bytes(), b"a")

    def test_known_aborted_partial_is_cleaned_without_adopting_unknown_files(self):
        partial = self.archives / "capture.partial.sqlite"
        partial.write_bytes(b"partial")
        runner.atomic_json(self.policy.root / "gantt-attempt.json", {"stage": "capturing", "partial": str(partial), "target": str(self.archives / "final.sqlite"), "partialInode": partial.stat().st_ino})
        self.policy.recover_attempt(self.profile, self.ledger([]))
        self.assertFalse(partial.exists())

    def test_low_space_blocks_preflight_before_any_capture(self):
        with patch.object(self.policy, "available", return_value=9_999_999_999):
            with self.assertRaisesRegex(runner.PolicyError, "DISK_LOW"):
                self.policy.require_space()
        self.assertEqual(list(self.archives.iterdir()), [])

    def test_atomic_state_keeps_primary_at_every_replace_boundary(self):
        path = self.policy.root / "journal.json"
        runner.atomic_json(path, {"version": 1})
        original = runner.os.replace

        def interrupt_before_primary(source, destination):
            self.assertTrue(path.is_file())
            if Path(destination) == path:
                raise OSError("simulated power loss")
            return original(source, destination)

        with patch.object(runner.os, "replace", side_effect=interrupt_before_primary):
            with self.assertRaises(OSError):
                runner.atomic_json(path, {"version": 2})
        self.assertEqual(runner.read_json(path), {"version": 1})
        runner.atomic_json(path, {"version": 2})
        self.assertEqual(runner.read_json(path), {"version": 2})

    def test_publishing_never_overwrites_an_unknown_existing_archive(self):
        partial = self.archives / "fresh.partial.sqlite"
        partial.write_bytes(b"fresh")
        target = self.archives / "owner.sqlite"
        target.write_bytes(b"owner data")
        with self.assertRaises(FileExistsError):
            runner.publish_archive(partial, target)
        self.assertEqual(target.read_bytes(), b"owner data")
        self.assertEqual(partial.read_bytes(), b"fresh")

    def test_existing_matching_bytes_without_owned_inode_are_not_adopted(self):
        entry = self.archive("unknown-final", b"same content", 10)
        runner.atomic_json(self.policy.root / "gantt-attempt.json", {"stage": "verified", "partial": str(self.archives / "missing.partial.sqlite"), "target": entry["path"], "partialInode": Path(entry["path"]).stat().st_ino + 1, "verifiedEntry": entry})
        with self.assertRaisesRegex(runner.PolicyError, "inode"):
            self.policy.recover_attempt(self.profile, self.ledger([]))
        self.assertEqual(Path(entry["path"]).read_bytes(), b"same content")

    def test_publish_sync_failure_keeps_old_copies_then_recovers_without_recapture(self):
        old = self.archive("old", b"old", 1)
        previous = self.archive("previous", b"previous", 2)
        runner.atomic_json(self.policy.ledger_path(self.profile), self.ledger([previous, old]))

        def capture(_profile, partial):
            partial.write_bytes(b"fresh verified archive")
            return {"projectIds": ["p"]}

        def verify(_profile, partial):
            return {"path": str(partial), "sha256": runner.digest(partial), "bytes": partial.stat().st_size, "summary": {"projectIds": ["p"]}}

        original_sync = runner.sync_directory
        def interrupt_sync(path):
            if path == self.archives:
                raise OSError("simulated archive directory sync failure")
            return original_sync(path)

        with patch.object(self.policy, "container", return_value={"id": "owned"}), patch.object(self.policy, "available", return_value=30_000_000_000), patch.object(self.policy, "capture_sqlite", side_effect=capture) as copied, patch.object(self.policy, "verify_backup", side_effect=verify), patch.object(runner, "sync_directory", side_effect=interrupt_sync):
            with self.assertRaises(OSError):
                self.policy.backup("gantt", True)
        copied.assert_called_once()
        self.assertTrue(Path(old["path"]).is_file())
        self.assertTrue(Path(previous["path"]).is_file())
        self.assertEqual(len(self.policy.ledger(self.profile)["backups"]), 2)
        attempt = runner.read_json(self.policy.root / "gantt-attempt.json")
        # Model interruption after link but before unlink; recovery must remove the owned alias.
        runner.os.link(attempt["target"], attempt["partial"])
        self.policy.recover_attempt(self.profile, self.policy.ledger(self.profile))
        self.assertFalse(Path(attempt["partial"]).exists())
        self.assertFalse(Path(old["path"]).exists())
        self.assertEqual(len(self.policy.ledger(self.profile)["backups"]), 2)
        self.assertEqual(Path(attempt["target"]).read_bytes(), b"fresh verified archive")

    def test_hourly_check_rejects_missing_and_corrupt_registered_copy(self):
        entry = self.archive("fresh", b"valid", 10)
        ledger = self.ledger([entry, self.archive("previous", b"previous", 9)])
        ledger["lastBackupAt"] = runner.utcnow()
        runner.atomic_json(self.policy.ledger_path(self.profile), ledger)
        with patch.object(self.policy, "available", return_value=30_000_000_000), patch.object(self.policy, "schedule_status", return_value={"healthy": True}):
            self.policy.check()
            Path(entry["path"]).write_bytes(b"bad")
            with self.assertRaises(runner.PolicyError):
                self.policy.check()
            Path(entry["path"]).unlink()
            with self.assertRaises(runner.PolicyError):
                self.policy.check()

    def test_status_reads_real_timer_flags_and_rejects_inactive_schedule(self):
        names = ["bb-storage-backup.timer", "bb-storage-check.timer", "bb-storage-backup.service", "bb-storage-check.service", "bb-storage-events.service"]
        output = "\n\n".join("Id=" + name + "\nLoadState=loaded\nUnitFileState=enabled\nActiveState=active\nResult=success\nExecMainStatus=0\nNextElapseUSecRealtime=tomorrow\nLastTriggerUSec=today" for name in names).encode()
        output += b"\n\nId=bb-storage-versions.service\nLoadState=loaded\nActiveState=failed\nResult=exit-code\nExecMainStatus=1"
        with patch.object(runner, "command", return_value=output) as command:
            status = self.policy.schedule_status()
        self.assertTrue(status["healthy"])
        self.assertEqual(status["units"]["bb-storage-versions.service"]["Result"], "exit-code")
        self.assertEqual(status["units"][names[0]]["NextElapseUSecRealtime"], "tomorrow")
        self.assertEqual(command.call_args.args[0][:2], ["systemctl", "show"])
        with patch.object(runner, "command", return_value=output.replace(b"ActiveState=active", b"ActiveState=inactive", 1)):
            self.assertFalse(self.policy.schedule_status()["healthy"])

    def test_deploy_excludes_parallel_policy_operations_for_entire_command(self):
        config = self.root / "config.json"
        config.write_text(json.dumps(self.config))
        phases = []

        def locked(phase):
            with self.assertRaises(runner.PolicyError):
                with runner.file_lock(self.policy.root / "operation.lock"):
                    self.fail("Concurrent operation entered during deployment")
            phases.append(phase)

        with patch.object(runner.Policy, "before_deploy", side_effect=lambda *_: locked("preflight")), patch.object(runner.subprocess, "run", side_effect=lambda *_args, **_kwargs: locked("command")), patch.object(runner.Policy, "post_deploy", side_effect=lambda *_: locked("post")):
            self.assertEqual(runner.main(["--config", str(config), "deploy", "--app", "gantt", "--", "owned-command"]), 0)
        self.assertEqual(phases, ["preflight", "command", "post"])

    def test_failed_deploy_still_reclaims_owned_build_cache_without_version_rotation(self):
        config = self.root / "config.json"
        config.write_text(json.dumps(self.config))
        with patch.object(runner.Policy, "before_deploy"), patch.object(runner.subprocess, "run", side_effect=runner.subprocess.CalledProcessError(1, ["build"])), patch.object(runner.Policy, "cache") as cache, patch.object(runner.Policy, "post_deploy") as after:
            self.assertEqual(runner.main(["--config", str(config), "deploy", "--app", "gantt", "--", "owned-build"]), 1)
        cache.assert_called_once()
        after.assert_not_called()

    def test_recover_cli_registers_verified_rename_before_rotation(self):
        entry = self.archive("final", b"verified", 10)
        runner.atomic_json(self.policy.ledger_path(self.profile), self.ledger([]))
        runner.atomic_json(self.policy.root / "gantt-attempt.json", {"stage": "verified", "partial": str(self.archives / "missing.partial.sqlite"), "target": entry["path"], "partialInode": Path(entry["path"]).stat().st_ino, "verifiedEntry": entry})
        config = self.root / "config.json"
        config.write_text(json.dumps(self.config))
        self.assertEqual(runner.main(["--config", str(config), "recover", "--app", "gantt"]), 0)
        self.assertEqual(self.policy.ledger(self.profile)["backups"][0]["path"], entry["path"])

    def test_preflight_does_not_replace_unfinished_source_deployment(self):
        attempt = self.policy.root / "gantt-deploy.json"
        runner.atomic_json(attempt, {"stage": "prepared", "sourceNamesBefore": ["original"]})
        with patch.object(self.policy, "backup") as backup:
            with self.assertRaisesRegex(runner.PolicyError, "reconciled"):
                self.policy.before_deploy("gantt", True)
        backup.assert_not_called()
        self.assertEqual(runner.read_json(attempt)["sourceNamesBefore"], ["original"])

    def test_capture_reserves_room_for_the_next_chunk(self):
        with patch.object(self.policy, "available", return_value=10_000_000_010):
            self.policy.require_space(10)
            with self.assertRaises(runner.PolicyError):
                self.policy.require_space(11)

    def test_sqlite_online_copy_preserves_all_projects_and_source(self):
        source = sqlite3.connect(self.profile["database_path"])
        source.executescript("CREATE TABLE projects(id TEXT PRIMARY KEY,name TEXT); CREATE TABLE tasks(project_id TEXT,id TEXT,name TEXT); CREATE TABLE saved_states(id TEXT,project_id TEXT,name TEXT,created_at TEXT,is_pinned INTEGER,pinned_at TEXT);")
        for i in range(11):
            source.execute("INSERT INTO projects VALUES(?,?)", (str(i), "project"))
            source.execute("INSERT INTO tasks VALUES(?,?,?)", (str(i), str(i), "task"))
        source.commit()
        source.close()
        before = runner.digest(self.profile["database_path"])
        target = self.archives / "online.sqlite"
        with patch.object(self.policy, "available", return_value=30_000_000_000):
            summary = self.policy.capture_sqlite(self.profile, target)
        entry = self.policy.verify_backup(self.profile, target)
        self.assertEqual(summary["projectIds"], entry["summary"]["projectIds"])
        self.assertEqual(len(summary["projectIds"]), 11)
        self.assertEqual(before, runner.digest(self.profile["database_path"]))

    def test_busy_lock_never_reclaims_another_owner(self):
        lock = self.root / "occupied.lock"
        with runner.file_lock(lock):
            with self.assertRaises(runner.PolicyError):
                with runner.file_lock(lock):
                    self.fail("occupied lock acquired")

    def test_corrupt_policy_cannot_lower_reserve_or_keep_only_one_copy(self):
        config = copy.deepcopy(self.config)
        config["keep_backups"] = 1
        with self.assertRaises(runner.PolicyError):
            runner.Policy(config)
        config = copy.deepcopy(self.config)
        config["minimum_free_bytes"] = 1
        with self.assertRaises(runner.PolicyError):
            runner.Policy(config)

    def test_docker_size_formats_are_checked(self):
        self.assertEqual(runner.parse_size("829898832"), 829_898_832)
        self.assertEqual(runner.parse_size(829898832), 829_898_832)
        self.assertEqual(runner.parse_size("713.5MB"), 713_500_000)
        self.assertEqual(runner.parse_size("1GiB"), runner.GIB)
        with self.assertRaises(runner.PolicyError):
            runner.parse_size("unknown")

    def test_real_buildx_json_selects_only_reclaimable_cache_and_confirms_limit(self):
        before = [{"ID": "ownedcache1", "Size": "2000000000", "Reclaimable": True}, {"ID": "activecache2", "Size": "5000000000", "Reclaimable": False}]
        after = [{"ID": "ownedcache1", "Size": "500000000", "Reclaimable": True}, before[1]]
        responses = ["\n".join(json.dumps(row) for row in before).encode(), b"pruned", "\n".join(json.dumps(row) for row in after).encode()]
        with patch.object(runner, "command", side_effect=responses) as command:
            self.policy.cache()
        prune = command.call_args_list[1].args[0]
        self.assertIn("id~=^(ownedcache1)$", prune)
        self.assertNotIn("activecache2", " ".join(prune))
        self.assertIn("--min-free-space", prune)
        status = runner.read_json(self.policy.root / "cache-status.json")
        self.assertEqual(status["reclaimableBytes"], 500_000_000)
        self.assertEqual(status["maximumBytes"], 1_000_000_000)

    def test_cli_options_after_action_are_not_swallowed(self):
        config = self.root / "config.json"
        config.write_text(json.dumps(self.config))
        with patch.object(runner.Policy, "backup") as backup:
            self.assertEqual(runner.main(["--config", str(config), "backup", "--app", "gantt", "--force"]), 0)
        backup.assert_called_once_with("gantt", True)

    def test_scheduled_units_report_snapshot_and_version_failures_independently(self):
        config = self.root / "config.json"
        self.config["profiles"].append({**self.profile, "name": "datalens"})
        config.write_text(json.dumps(self.config))
        units = Path(__file__).parent
        backup_unit = (units / "bb-storage-backup.service").read_text().splitlines()
        self.assertIn("OnSuccess=bb-storage-versions.service", backup_unit)

        def execute(unit):
            start, = [line for line in unit if line.startswith("ExecStart=")]
            self.assertTrue(start.startswith("ExecStart=/usr/local/sbin/bb-storage-policy "))
            return runner.main(["--config", str(config), *start.split()[1:]])

        versions_unit = (units / "bb-storage-versions.service").read_text().splitlines()
        with patch.object(runner.Policy, "backup") as backup, patch.object(runner.Policy, "version_sources"), \
                patch.object(runner.Policy, "version_images", side_effect=runner.PolicyError("image missing")) as images:
            self.assertEqual(execute(backup_unit), 0)
            self.assertEqual([call.args for call in backup.call_args_list], [("gantt", False), ("datalens", False)])
            images.assert_not_called()
            self.assertEqual(execute(versions_unit), 1)
            self.assertEqual([call.args[0]["name"] for call in images.call_args_list], ["gantt", "datalens"])
            self.assertEqual(backup.call_count, 2)

            backup.reset_mock()
            backup.side_effect = [runner.PolicyError("snapshot failed"), None]
            self.assertEqual(execute(backup_unit), 1)
            self.assertEqual(backup.call_count, 2)

    def source_versions(self):
        current = self.root / "current"
        current.mkdir()
        (current / "app.txt").write_text("current application")
        versions = self.root / "releases"
        versions.mkdir()
        paths = []
        for number in (1, 2, 3):
            folder = versions / ("20261105-abcdef12-r%d-previous-current" % number)
            folder.mkdir()
            (folder / "package.json").write_text(json.dumps({"version": number}))
            paths.append(folder)
        self.profile["versions"] = {"kind": "previous-current", "root": str(versions), "current": str(current), "adopt": [str(p) for p in paths]}
        return current, versions, paths

    def test_source_rotation_preserves_current_and_one_previous_and_unknown(self):
        current, versions, paths = self.source_versions()
        unknown = versions / "manual-owner-archive"
        unknown.mkdir()
        (unknown / "owner.txt").write_text("unique")
        with patch.object(runner, "command", return_value=b"[]"):
            self.policy.version_sources(self.profile, enroll=True)
        self.assertEqual((current / "app.txt").read_text(), "current application")
        self.assertTrue(paths[2].is_dir())
        self.assertFalse(paths[0].exists())
        self.assertFalse(paths[1].exists())
        self.assertEqual((unknown / "owner.txt").read_text(), "unique")

    def test_source_with_credential_file_blocks_entire_rotation(self):
        _, _, paths = self.source_versions()
        secret = paths[0] / "production.key"
        secret.write_text("credential fixture")
        with self.assertRaises(runner.PolicyError):
            self.policy.version_sources(self.profile, enroll=True)
        self.assertTrue(all(p.is_dir() for p in paths))
        self.assertEqual(secret.read_text(), "credential fixture")

    def test_source_retirement_recovers_partial_deletion_only_from_sealed_plan(self):
        _, _, paths = self.source_versions()
        entries = [{"path": str(p), "order": n, "files": self.policy.source_inventory(p)} for n, p in enumerate(paths, 1)]
        runner.atomic_json(self.policy.root / "gantt-versions.json", {"profile": "gantt", "previousSources": entries, "retirementPaths": [str(paths[0]), str(paths[1])]})
        (paths[0] / "package.json").unlink()
        with patch.object(runner, "command", return_value=b"[]"):
            self.policy.version_sources(self.profile)
        self.assertTrue(paths[2].exists())
        self.assertFalse(paths[0].exists())

    def test_version_images_delete_only_the_third_registered_version(self):
        self.profile["versions"] = {"kind": "images", "containers": ["app"], "repositories": ["application"]}
        active = ["sha256:" + "a" * 64]
        removed = []

        def fake(args, **_kwargs):
            if args == ["docker", "inspect", "app"]:
                return json.dumps([{"Name": "/app", "Image": active[0], "Config": {"Image": "application:current"}}]).encode()
            if args[:3] == ["docker", "image", "inspect"]:
                return json.dumps([{"Id": args[3]}]).encode()
            if args[:3] == ["docker", "image", "rm"]:
                removed.append(args[-1])
                return b""
            if args[:3] == ["docker", "ps", "-aq"]:
                return b""
            raise AssertionError(args)

        with patch.object(runner, "command", side_effect=fake), patch.object(runner.subprocess, "run", return_value=SimpleNamespace(returncode=0)):
            for letter in "abc":
                active[0] = "sha256:" + letter * 64
                self.policy.version_images(self.profile)
        self.assertEqual(removed, ["sha256:" + "a" * 64])
        ledger = runner.read_json(self.policy.root / "gantt-images.json")
        self.assertEqual(len(ledger["versions"]), 2)

    def test_parent_bind_mount_protects_every_previous_source_child(self):
        _, versions, paths = self.source_versions()
        def mounted(args, **_kwargs):
            return json.dumps([{"Mounts": [{"Source": str(versions)}]}]).encode() if args[1] == "inspect" else b"container"
        with patch.object(runner, "command", side_effect=mounted):
            with self.assertRaisesRegex(runner.PolicyError, "mounted"):
                self.policy.version_sources(self.profile, enroll=True)
        self.assertTrue(all(p.exists() and (p / "package.json").exists() for p in paths))

    def test_native_project_lock_matches_protocol_and_never_reclaims(self):
        root = self.root / "native-locks"
        root.mkdir()
        profile = {"production_lock": str(root / "production.lock")}
        with runner.project_lock(profile):
            meta = runner.read_json(root / "production.lock/metadata.json")
            self.assertGreater(meta["pid"], 0)
            self.assertEqual(meta["command"], "storage-policy:backup")
            with self.assertRaises(runner.PolicyError):
                with runner.project_lock(profile):
                    self.fail("reclaimed a live lock")
        self.assertFalse((root / "production.lock").exists())


if __name__ == "__main__":
    unittest.main()
