from copy import deepcopy
import unittest
from gate import classify, coverage, distinct, evidence, load, validate


class QualityGate(unittest.TestCase):
    def setUp(self):
        self.rows = load()
        self.ref = self.rows[0]['tests'][0]

    def test_duplicates(self):
        with self.assertRaises(ValueError):
            distinct([('tests', []), ('tests', [])])
        with self.assertRaises(ValueError):
            validate(self.rows + [deepcopy(self.rows[0])])

    def test_unlinked_source_and_test(self):
        with self.assertRaises(ValueError):
            coverage([r for r in self.rows if 'factory/provider.mjs' not in r['files']], [])
        with self.assertRaises(ValueError):
            coverage(self.rows, [('factory/tests/new.mjs#missing', 'pass', '')])

    def test_skip_missing_and_duplicate_are_not_proof(self):
        row = dict(self.rows[0], tests=[self.ref])
        passed = (self.ref, 'pass', '')
        evidence([row], [passed])
        for bad in ([], [passed, passed], [(self.ref, 'skip', '')], [(self.ref, 'fail', '')]):
            with self.assertRaises(ValueError):
                evidence([row], bad)

    def test_mutation_must_have_one_target(self):
        self.rows[0]['mutations'][0]['before'] = 'wrong token'
        with self.assertRaises(ValueError):
            validate(self.rows)

    def test_mutation_must_be_detected_by_its_own_test(self):
        ref = self.ref
        for items in ([], [('other', 'fail', 'ERR_ASSERTION')], [(ref, 'fail', 'ERR_MODULE_NOT_FOUND')]):
            self.assertEqual(classify(1, items, ref, False), 'invalid')
        self.assertEqual(classify(0, [(ref, 'pass', '')], ref, False), 'survived')
        self.assertEqual(classify(1, [(ref, 'fail', 'ERR_ASSERTION')], ref, False), 'killed')

    def test_requirement_needs_mutation(self):
        self.rows[0]['mutations'] = []
        with self.assertRaisesRegex(ValueError, 'missing mutation'):
            validate(self.rows)

    def test_html_escapes_requirement_text(self):
        from render import html
        self.rows[0]['must'] = '<script>alert(1)</script>'
        page = html(dict(requirements=self.rows, tests=[], graph={}, version='test',
                         mutations={}, python={}, browser=False, docker=False))
        self.assertIn('&lt;script&gt;alert(1)&lt;/script&gt;', page)
        self.assertNotIn('<script>alert(1)', page)
