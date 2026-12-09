from __future__ import annotations

import contextlib
import errno
import io
import json
from pathlib import Path
import subprocess
import sqlite3
import sys
import tempfile
import unittest
from unittest.mock import patch

import assistant_core


class CoreDiagnosticsTest(unittest.TestCase):
    def run_core(self, lines: str, *, init_error: Exception | None = None):
        output, diagnostics = io.StringIO(), io.StringIO()
        with patch.object(sys, "argv", ["assistant_core", "--data-dir", "synthetic"]), \
                patch.object(sys, "stdin", io.StringIO(lines)), \
                contextlib.redirect_stdout(output), contextlib.redirect_stderr(diagnostics), \
                patch.object(assistant_core, "AssistantService", side_effect=init_error), \
                patch.object(assistant_core, "dispatch", side_effect=RuntimeError("SECRET_BODY /private/key")):
            result = assistant_core.main()
        return result, output.getvalue(), diagnostics.getvalue()

    def test_request_failure_is_fixed_and_rpc_remains_generic(self):
        result, output, diagnostics = self.run_core(json.dumps({"jsonrpc": "2.0", "id": 7, "method": "SECRET_METHOD", "params": {"secret": "SECRET_BODY"}}) + "\n")
        self.assertEqual(result, 0)
        self.assertEqual(json.loads(output)["error"]["code"], "INTERNAL_ERROR")
        self.assertEqual(json.loads(output)["id"], 7)
        self.assertEqual(diagnostics.splitlines(), [
            "QQ_INSIGHT_CORE_DIAG_V1 service_init", "QQ_INSIGHT_CORE_DIAG_V1 ready",
            "QQ_INSIGHT_CORE_DIAG_V1 internal_error", "QQ_INSIGHT_CORE_DIAG_V1 stopped"])

    def test_startup_failure_does_not_disclose_exception(self):
        result, output, diagnostics = self.run_core("", init_error=RuntimeError("SECRET_BODY /private/key"))
        self.assertEqual((result, output), (1, ""))
        self.assertEqual(diagnostics.splitlines(), ["QQ_INSIGHT_CORE_DIAG_V1 service_init", "QQ_INSIGHT_CORE_DIAG_V1 startup_failed", "QQ_INSIGHT_CORE_DIAG_V1 unexpected_error"])

    def test_startup_failure_categories_are_fixed_and_private(self):
        for error, category in (
            (PermissionError("SECRET_BODY"), "permission_denied"),
            (OSError(errno.ENOSPC, "SECRET_BODY"), "disk_full"),
            (FileNotFoundError("SECRET_BODY"), "file_missing"),
            (sqlite3.DatabaseError("SECRET_BODY"), "sqlite_error"),
            (ImportError("SECRET_BODY"), "dependency_missing"),
        ):
            with self.subTest(category=category):
                result, output, diagnostics = self.run_core("", init_error=error)
                self.assertEqual((result, output), (1, ""))
                self.assertEqual(diagnostics.splitlines(), [
                    "QQ_INSIGHT_CORE_DIAG_V1 service_init",
                    "QQ_INSIGHT_CORE_DIAG_V1 startup_failed",
                    f"QQ_INSIGHT_CORE_DIAG_V1 {category}",
                ])

    def test_emitter_rejects_dynamic_values(self):
        diagnostics = io.StringIO()
        with contextlib.redirect_stderr(diagnostics):
            assistant_core.diagnostic("SECRET_BODY")
        self.assertEqual(diagnostics.getvalue(), "")

    def test_real_entrypoint_health_keeps_stdout_rpc_only(self):
        with tempfile.TemporaryDirectory() as folder:
            result = subprocess.run(
                [sys.executable, str(Path(assistant_core.__file__)), "--data-dir", folder],
                input='{"jsonrpc":"2.0","id":1,"method":"system.health"}\n',
                capture_output=True, text=True, encoding="utf-8", timeout=30,
            )
        self.assertEqual(result.returncode, 0)
        self.assertEqual(json.loads(result.stdout)["id"], 1)
        self.assertEqual(result.stderr.splitlines(), [
            "QQ_INSIGHT_CORE_DIAG_V1 starting", "QQ_INSIGHT_CORE_DIAG_V1 service_import",
            "QQ_INSIGHT_CORE_DIAG_V1 service_init", "QQ_INSIGHT_CORE_DIAG_V1 ready",
            "QQ_INSIGHT_CORE_DIAG_V1 stopped",
        ])
