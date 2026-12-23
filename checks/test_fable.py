import unittest
from unittest.mock import patch
from subprocess import CompletedProcess
from control import guest


class ModelSelection(unittest.TestCase):
    def test_explicit_and_default(self):
        for selected in (True, False):
            with patch.object(guest, "environment", return_value={}), \
                 patch.object(guest, "authenticate") as login, \
                 patch.object(guest.sp, "run", return_value=CompletedProcess([], 0, stdout=b"ok")) as run:
                self.assertEqual(guest.invoke("claude", "test", selected), "ok")
                self.assertEqual(login.call_args.args[0], "claude")
                args = run.call_args.args[0]
                self.assertEqual(args[args.index("--tools")+1], "")
                self.assertEqual("--model" in args, selected)
                if selected:
                    self.assertEqual(args[-2:], ["--model", "fable"])

    def test_wrong_provider(self):
        with self.assertRaises(ValueError):
            guest.invoke("codex", "test", True)
