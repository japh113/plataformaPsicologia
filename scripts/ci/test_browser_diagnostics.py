import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import run
from common import SuiteFailure, verify


class BrowserDiagnosisTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.summary = self.root / 'summary.md'
        self.artifact = self.root / 'export' / 'browser'
        self.browser = self.root / 'browser'
        (self.browser / 'work').mkdir(parents=True)

    def fail_browser(self, evidence=None, setup=False, seal_error=False):
        if evidence is not None:
            (self.browser / 'work' / 'results.json').write_bytes(evidence)
        classification = {'mode': 'full'}
        identity = {'run': '123', 'attempt': '2', 'sha': 'a' * 40}
        box = Mock(path=self.root, isolation={})
        failure = SuiteFailure({'command': ['synthetic'], 'exit': 23})
        (box.start if setup else box.review).side_effect = failure
        with (patch.dict(os.environ, GITHUB_STEP_SUMMARY=str(self.summary)),
              patch.multiple(run, OUT=self.artifact.parent, PRIVATE=self.root / 'private', KINDS=['CARE']),
              patch('run.signal.signal'), patch('run.identity', return_value=identity),
              patch('run.classify', return_value=classification), patch('run.Sandbox', return_value=box),
              patch('run.seal', wraps=run.seal, side_effect=OSError('private') if seal_error else None)):
            if seal_error:
                with self.assertRaises(OSError):
                    run.main('browser')
            else:
                self.assertEqual(run.main('browser'), 1)
                verify(self.artifact)
        box.cleanup.assert_called_once()
        report = json.loads((self.artifact / 'report.json').read_text())
        self.assertEqual(report['status'], 'failure')
        self.assertEqual(report['suites'][0]['exit'], 23)
        return self.summary.read_text()

    def test_failure_summary_reuses_sealed_artifact_and_excludes_private_fields(self):
        private = 'CI_SENSITIVE_FIXTURE\n::error:: | `arbitrary` [link](https://private.invalid/?query=value)'
        evidence = {
            'results': [{'id': 'CARE04', 'status': 'FAIL', 'failureCategory': 'timeout', 'note': private},
                        {'id': private, 'status': 'FAIL', 'failureCategory': private}],
            'events': [{'scenario': 'CARE04', 'type': 'http', 'expected': False, 'status': 429,
                        'path': private, 'body': private, 'headers': {'Authorization': private}},
                       {'scenario': 'CARE04', 'kind': 'http', 'expected': True, 'status': 403},
                       {'scenario': 'CARE04', 'type': private, 'expected': False, 'status': 501}],
            'screenshots': [{'scenario': 'CARE04', 'file': 'screenshots/care-failure.png', 'secretsMasked': True}],
            'stdout': private,
        }
        screenshots = self.browser / 'out' / 'screenshots'
        screenshots.mkdir(parents=True)
        (screenshots / 'care-failure.png').write_bytes(b'\x89PNG\r\n\x1a\n')
        summary = self.fail_browser(json.dumps(evidence).encode())
        self.assertIn('Suite: `CARE`', summary)
        self.assertIn('`CARE04` · `timeout`', summary)
        self.assertIn('`CARE04` · `unexpected-http` · HTTP 429', summary)
        self.assertIn(f'`report.json` in artifact `ci-browser-123-2-{"a" * 40}`', summary)
        self.assertNotRegex(summary, 'CI_SENSITIVE_FIXTURE|::error::|private.invalid|403|501')
        self.assertTrue((self.artifact / 'failure-CARE/screenshots/CARE04-1.png').is_file())

    def test_missing_or_invalid_evidence_leaves_suite_only(self):
        for evidence in (None, b'{', b'\xff', b'[]', b'{"results": {}, "events": [null]}'):
            with self.subTest(evidence=evidence):
                (self.browser / 'work' / 'results.json').unlink(missing_ok=True)
                self.summary.unlink(missing_ok=True)
                summary = self.fail_browser(evidence, setup=True)
                self.assertIn('Suite: `CARE`', summary)
                self.assertIn('No structured scenario failure was available', summary)
                self.assertNotIn('CARE04', summary)

    def test_partial_evidence_tolerates_unknown_fields_and_unsealed_artifact(self):
        evidence = {
            'results': [{'id': 'CARE04', 'status': 'FAIL', 'failureCategory': ['private']}],
            'events': [{'kind': 'http', 'expected': False, 'status': '429'},
                       {'scenario': 'CARE04', 'kind': 'http', 'expected': 'false', 'status': 500}],
        }
        summary = self.fail_browser(json.dumps(evidence).encode(), seal_error=True)
        self.assertIn('`CARE04` · `unspecified`', summary)
        self.assertIn('- `unexpected-http`', summary)
        self.assertNotRegex(summary, 'HTTP|429|500|private|ci-browser-')
