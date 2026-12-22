from __future__ import annotations

import os
import re
import stat
import unittest
from pathlib import Path

from dratek_gateway.config import Config
from dratek_gateway.security import AuthLimiter, TokenStore, extract_token, stable_gateway_id

from .simulator import TempState

ROOT = Path(__file__).resolve().parents[1]


class Tokens(unittest.TestCase):
    def test_token_file_is_private_and_verification_works(self):
        with TempState() as state:
            store = TokenStore(state / "token")
            mode = stat.S_IMODE(os.stat(state / "token").st_mode)
            self.assertEqual(mode, 0o600)
            token = store.read_token()
            self.assertGreaterEqual(len(token), 24)
            self.assertTrue(store.verify(token))
            for wrong in ("", None, token[:-1], token + "x", "x" * 5000):
                self.assertFalse(store.verify(wrong))
            # A second instance (restart) accepts the same token.
            self.assertTrue(TokenStore(state / "token").verify(token))

    def test_rotation_invalidates_the_old_token(self):
        with TempState() as state:
            store = TokenStore(state / "token")
            old = store.read_token()
            new = store.rotate()
            self.assertNotEqual(old, new)
            self.assertFalse(store.verify(old))
            self.assertTrue(store.verify(new))

    def test_header_extraction(self):
        self.assertEqual(extract_token({"Authorization": "Bearer abc"}), "abc")
        self.assertEqual(extract_token({"authorization": "bearer abc"}), "abc")
        self.assertEqual(extract_token({"X-Dratek-Token": "abc"}), "abc")
        self.assertIsNone(extract_token({"Authorization": "Basic abc"}))
        self.assertIsNone(extract_token({}))

    def test_limiter_locks_out_and_releases(self):
        now = [0.0]
        limiter = AuthLimiter(max_failures=3, window=10, lockout=5, clock=lambda: now[0])
        for _ in range(3):
            limiter.record_failure("a")
        self.assertTrue(limiter.locked("a"))
        self.assertFalse(limiter.locked("b"))
        now[0] = 6
        self.assertFalse(limiter.locked("a"))

    def test_comparison_uses_constant_time_primitive(self):
        import inspect

        from dratek_gateway import security

        self.assertIn("hmac.compare_digest", inspect.getsource(security.TokenStore.verify))


class Identity(unittest.TestCase):
    def test_id_is_stable_independent_of_everything_but_the_machine(self):
        with TempState() as one, TempState() as two:
            machine = one / "machine-id"
            machine.write_text("0123456789abcdef0123456789abcdef\n")
            first = stable_gateway_id(one, str(machine))
            self.assertRegex(first, r"^pro-[0-9a-f]{12}$")
            self.assertEqual(stable_gateway_id(one, str(machine)), first)
            # Fresh state directory, same machine: same identity (reinstall keeps it).
            self.assertEqual(stable_gateway_id(two, str(machine)), first)
            self.assertNotIn("0123456789abcdef", first)

    def test_without_machine_id_a_random_one_is_persisted(self):
        with TempState() as state:
            first = stable_gateway_id(state, "/nonexistent/machine-id")
            self.assertEqual(stable_gateway_id(state, "/nonexistent/machine-id"), first)


class ConfigTests(unittest.TestCase):
    def test_environment_and_clamping(self):
        cfg = Config.from_env({
            "DRATEK_GATEWAY_PORT": "9000", "DRATEK_GATEWAY_MAX_PARALLEL": "99",
            "DRATEK_GATEWAY_REQUIRE_TOKEN": "0", "DRATEK_GATEWAY_STATE_DIR": "/tmp/x",
        })
        self.assertEqual((cfg.port, cfg.max_parallel, cfg.require_token), (9000, 10, False))
        self.assertEqual(Config.from_env({"DRATEK_GATEWAY_MAX_PARALLEL": "0"}).max_parallel, 1)
        self.assertEqual(Config.from_env({}).max_parallel, 10)
        self.assertTrue(Config.from_env({}).require_token)
        self.assertFalse(Config.from_env({}).allow_partial)


class RepositoryHygiene(unittest.TestCase):
    """Nothing from the bench (addresses, IPs, keys, tokens) may be committed."""

    ALLOWED_MACS = re.compile(r"^(02:00:00:|AA:BB:CC:DD:EE:|00:00:00:00:00:00|FF:FF:FF:FF:FF:FF)", re.I)

    def files(self):
        for path in ROOT.rglob("*"):
            if path.is_file() and ".git" not in path.parts and "__pycache__" not in path.parts and path.suffix not in {".pyc"}:
                yield path

    def test_no_real_addresses_ips_keys_or_tokens(self):
        mac = re.compile(r"\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b")
        offenders = []
        for path in self.files():
            text = path.read_text(encoding="utf-8", errors="ignore")
            for match in mac.finditer(text):
                if not self.ALLOWED_MACS.match(match.group(0).replace("-", ":")):
                    offenders.append((path.name, match.group(0)))
            needles = ("192.168." + "1.190", "BEGIN " + "OPENSSH PRIVATE KEY", "BEGIN " + "RSA PRIVATE KEY", "ssh-ed25519 " + "AAAA")
            for needle in needles:
                if path.name != Path(__file__).name and needle in text:
                    offenders.append((path.name, needle))
        self.assertEqual(offenders, [])

    def test_no_prototype_artifacts_are_shipped(self):
        names = {p.name for p in self.files()}
        for forbidden in ("targets.json", "targets20.json", "waves.log", "parallel.log", "batch.log", "retry.log", "waves.py", "send20.py", "batch20.py", "measure.py"):
            self.assertNotIn(forbidden, names)

    def test_service_never_imports_the_prototype_or_home_assistant(self):
        bad = re.compile(r"^\s*(?:from|import)\s+(waves|send20|homeassistant|PIL|core)\b", re.M)
        for path in (ROOT / "dratek_gateway").glob("*.py"):
            self.assertIsNone(bad.search(path.read_text()), path.name)


if __name__ == "__main__":
    unittest.main()
