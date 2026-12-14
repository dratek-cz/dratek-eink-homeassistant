"""OTA/flash job bookkeeping: no double upload, bounded history (audit B-07)."""

from __future__ import annotations

import sys
import time
import unittest
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_helpers import load_defs  # noqa: E402


class JobTests(unittest.TestCase):
    def setUp(self):
        scope = load_defs(
            "gateway.py",
            ["_active_job", "_prune_jobs"],
            {
                "time": time,
                "Any": Any,
                "dict": dict,
                "JOB_HISTORY_LIMIT": 20,
                "JOB_STALE_SECONDS": 900,
                "_JOB_FINAL_STATES": frozenset({"done", "failed", "succeeded"}),
            },
        )
        self.active = scope["_active_job"]
        self.prune = scope["_prune_jobs"]

    def test_a_running_job_for_the_same_gateway_is_found(self):
        jobs = {"a": {"gateway_id": "g1", "status": "uploading", "updated_at": time.time()}}
        self.assertIs(jobs["a"], self.active(jobs, "g1"))
        self.assertIsNone(self.active(jobs, "g2"))

    def test_finished_and_stale_jobs_do_not_block(self):
        jobs = {
            "a": {"gateway_id": "g1", "status": "done", "updated_at": time.time()},
            "b": {"gateway_id": "g1", "status": "preparing", "updated_at": time.time() - 3600},
        }
        self.assertIsNone(self.active(jobs, "g1"))

    def test_history_is_bounded_and_running_jobs_survive(self):
        jobs = {
            str(i): {"status": "done", "created_at": i} for i in range(50)
        }
        jobs["live"] = {"status": "running", "created_at": 0}
        self.prune(jobs, 20)
        self.assertEqual(21, len(jobs))
        self.assertIn("live", jobs)
        self.assertIn("49", jobs)
        self.assertNotIn("0", jobs)


if __name__ == "__main__":
    unittest.main()
