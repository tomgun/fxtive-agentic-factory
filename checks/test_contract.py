"""The published contract can be implemented outside Fxtive: the Python reference for the working
directory identifier gives the values of the fixtures that Fxtive's own computation is pinned to."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('workdir_digest', ROOT / 'contract/workdir_digest.py')
reference = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reference)


class WorkdirDigest(unittest.TestCase):
    def test_reference_implementation_matches_every_fixture(self):
        cases = json.loads((ROOT / 'contract/fixtures/workdir-digest.json').read_text(encoding='utf-8'))['cases']
        self.assertGreaterEqual(len(cases), 5)
        for case in cases:
            with self.subTest(case['name']), tempfile.TemporaryDirectory() as tmp:
                for name, text in case['files'].items():
                    target = Path(tmp) / name
                    target.parent.mkdir(parents=True, exist_ok=True)
                    # newline='' keeps the bytes of the fixture: a carriage return is content.
                    with open(target, 'w', encoding='utf-8', newline='') as f:
                        f.write(text)
                self.assertEqual(reference.listed(tmp), case['listed'])
                self.assertEqual(reference.digest(tmp), case['digest'])

    def test_order_is_not_code_point_order(self):
        # The fixture holds a pair that sorts differently by code point and by UTF-16 code unit.
        case = next(c for c in json.loads((ROOT / 'contract/fixtures/workdir-digest.json').read_text(encoding='utf-8'))['cases'] if '😀.md' in c['files'])
        self.assertNotEqual(sorted(case['listed']), case['listed'])

    def test_a_link_is_not_followed_and_a_changed_byte_changes_the_identifier(self):
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / 'a.md').write_text('one\n')
            first = reference.digest(tmp)
            os.symlink(Path(tmp) / 'a.md', Path(tmp) / 'b.md')
            self.assertEqual(reference.digest(tmp), first)
            (Path(tmp) / 'a.md').write_text('two\n')
            self.assertNotEqual(reference.digest(tmp), first)


if __name__ == '__main__':
    unittest.main()
