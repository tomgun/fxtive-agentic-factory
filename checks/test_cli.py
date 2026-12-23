from test_pilot import ROOT
import guest
from unittest.mock import patch
from types import SimpleNamespace
import unittest


class TestLogin(unittest.TestCase):
    def test_claude_subscription(self):
        with patch('subprocess.run',return_value=SimpleNamespace(stdout=b'{"authMethod":"claude.ai","loggedIn":true}')):
            guest.authenticate('claude',{},'.')

    def test_codex_subscription(self):
        with patch('subprocess.run',return_value=SimpleNamespace(stdout=b'',stderr=b'Logged in using ChatGPT\n')):
            guest.authenticate('codex',{},'.')
