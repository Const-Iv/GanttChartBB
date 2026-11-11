import hashlib
import importlib.util
import io
import json
from pathlib import Path
import sys
import tarfile
import tempfile
import unittest
from unittest.mock import patch
from contextlib import ExitStack

SPEC = importlib.util.spec_from_file_location("storage_install", Path(__file__).with_name("install.py"))
installer = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(installer)


class InstallationBoundaryTests(unittest.TestCase):
    def test_failed_upgrade_restores_active_files_and_installation_ownership(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            installed = root / "installed"
            runtime = installed / "runtime"
            runtime.mkdir(parents=True)
            node = runtime / "node"
            node.write_bytes(b"known runtime")
            (runtime / "provenance.json").write_text(json.dumps({"binarySha256": installer.sha(node)}))
            config = root / "etc" / "policy.json"
            manifest_path = installed / "installation.json"

            def package(version):
                files = {"policy.json": version.encode(), "runner.py": b"runner", "release_retention.mjs": b"retention", "test.service": b"unit"}
                files["package-manifest.json"] = json.dumps({"schemaVersion": "bb-storage-package/v1", "files": {name: hashlib.sha256(value).hexdigest() for name, value in files.items()}}).encode()
                archive = root / (version + ".tar.gz")
                with tarfile.open(archive, "w:gz") as output:
                    for name, value in files.items():
                        entry = tarfile.TarInfo(name)
                        entry.size = len(value)
                        output.addfile(entry, io.BytesIO(value))
                return archive, installer.sha(archive)

            with ExitStack() as stack:
                for key, value in {"ROOT": installed, "MANIFEST": manifest_path, "CONFIG": config, "UNIT_ROOT": root / "units", "WRAPPER_PATH": root / "bin" / "bb-storage-policy", "UNITS": ["test.service"]}.items():
                    stack.enter_context(patch.object(installer, key, value))
                first, first_sha = package("first")
                with patch.object(sys, "argv", ["install", str(first), first_sha]), patch.object(installer, "run", return_value="ok"):
                    installer.main()
                before = json.loads(manifest_path.read_text())
                second, second_sha = package("second")
                reloads = []

                def fail_first_reload(args):
                    if args == ["systemctl", "daemon-reload"]:
                        reloads.append(args)
                        if len(reloads) == 1:
                            raise RuntimeError("simulated reload failure")
                    return "ok"

                with patch.object(sys, "argv", ["install", str(second), second_sha]), patch.object(installer, "run", side_effect=fail_first_reload):
                    with self.assertRaisesRegex(RuntimeError, "reload failure"):
                        installer.main()
                self.assertEqual(config.read_bytes(), b"first")
                self.assertEqual(json.loads(manifest_path.read_text()), before)
                self.assertEqual((installed / "current").resolve(), installed / "releases" / first_sha)
                self.assertTrue(Path(before["rollbackPath"]).is_file())

                class PowerLoss(BaseException):
                    pass

                third, third_sha = package("third")
                def power_loss(args):
                    if args[0] == "systemd-analyze":
                        raise PowerLoss()
                    return "ok"

                with patch.object(sys, "argv", ["install", str(third), third_sha]), patch.object(installer, "run", side_effect=power_loss):
                    with self.assertRaises(PowerLoss):
                        installer.main()
                self.assertEqual(config.read_bytes(), b"third")
                self.assertTrue((installed / "install.pending.json").exists())
                with patch.object(installer, "run", return_value="ok"):
                    installer.recover_installation()
                self.assertEqual(config.read_bytes(), b"first")
                self.assertEqual(json.loads(manifest_path.read_text()), before)
                self.assertEqual((installed / "current").resolve(), installed / "releases" / first_sha)
                self.assertFalse((installed / "install.pending.json").exists())

    def test_symlinked_installation_target_is_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            outside = root / "outside"
            outside.mkdir()
            (root / "link").symlink_to(outside, target_is_directory=True)
            with self.assertRaisesRegex(RuntimeError, "Symlink"):
                installer.write_new(root / "link" / "config", b"data")
            self.assertFalse((outside / "config").exists())

    def test_existing_file_is_never_truncated_by_new_file_writer(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder).resolve() / "old"
            path.write_bytes(b"keep")
            with self.assertRaises(FileExistsError):
                installer.write_new(path, b"replace")
            self.assertEqual(path.read_bytes(), b"keep")

    def test_valid_archive_digest_does_not_authorize_path_traversal(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            archive = root / "attack.tar.gz"
            with tarfile.open(archive, "w:gz") as output:
                entry = tarfile.TarInfo("../outside")
                entry.size = 6
                output.addfile(entry, io.BytesIO(b"unsafe"))
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            with patch.object(installer, "ROOT", root / "installed"), patch.object(installer, "MANIFEST", root / "installed" / "installation.json"), patch.object(sys, "argv", ["install", str(archive), digest]):
                with self.assertRaisesRegex(RuntimeError, "Unsafe package member"):
                    installer.main()
            self.assertFalse((root / "installed" / "releases" / "outside").exists())

    def test_modified_package_file_is_rejected_before_system_commands(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder).resolve()
            archive = root / "changed.tar.gz"
            contents = {"package-manifest.json": json.dumps({"schemaVersion": "bb-storage-package/v1", "files": {"runner.py": "0" * 64}}).encode(), "runner.py": b"tampered"}
            with tarfile.open(archive, "w:gz") as output:
                for name, value in contents.items():
                    entry = tarfile.TarInfo(name)
                    entry.size = len(value)
                    output.addfile(entry, io.BytesIO(value))
            digest = hashlib.sha256(archive.read_bytes()).hexdigest()
            with patch.object(installer, "ROOT", root / "installed"), patch.object(installer, "MANIFEST", root / "installed" / "installation.json"), patch.object(sys, "argv", ["install", str(archive), digest]), patch.object(installer, "run") as run:
                with self.assertRaisesRegex(RuntimeError, "Unsealed package"):
                    installer.main()
                run.assert_not_called()


if __name__ == "__main__":
    unittest.main()
