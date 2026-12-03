import json
import os
import signal
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

import run
from common import SuiteFailure, verify


PNG_SIGNATURE = b'\x89PNG\r\n\x1a\n'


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
        report = json.loads((self.artifact / 'report.json').read_text(encoding='utf-8'))
        self.assertEqual(report['status'], 'failure')
        self.assertEqual(report['suites'][0]['exit'], 23)
        return self.summary.read_text(encoding='utf-8')

    def test_failure_summary_reuses_sealed_artifact_and_excludes_private_fields(self):
        private = 'CI_SENSITIVE_FIXTURE\n::error:: | `arbitrary` [link](https://private.invalid/?query=value)'
        evidence = {
            'results': [{'id': 'CARE04', 'status': 'FAIL', 'failureCategory': 'timeout', 'note': private},
                        {'id': private, 'status': 'FAIL', 'failureCategory': private}],
            'events': [{'scenario': 'CARE04', 'type': 'http', 'expected': False, 'status': 429,
                        'path': private, 'body': private, 'headers': {'Authorization': private}},
                       {'scenario': 'CARE04', 'kind': 'http', 'expected': True, 'status': 403},
                       {'scenario': 'CARE04', 'type': private, 'expected': False, 'status': 501}],
            'stdout': private,
        }
        summary = self.fail_browser(json.dumps(evidence).encode())
        self.assertIn('Suite: `CARE`', summary)
        self.assertIn('`CARE04` · `timeout`', summary)
        self.assertIn('`CARE04` · `unexpected-http` · HTTP 429', summary)
        self.assertIn(f'`report.json` in artifact `ci-browser-123-2-{"a" * 40}`', summary)
        self.assertNotRegex(summary, 'CI_SENSITIVE_FIXTURE|::error::|private.invalid|403|501')

    def capture_failure(self):
        evidence = {
            'results': [{'id': 'CARE04', 'status': 'FAIL', 'failureCategory': 'timeout'}],
            'screenshots': [{'scenario': 'CARE04', 'file': 'screenshots/care-failure.png', 'secretsMasked': True}],
        }
        summary = self.fail_browser(json.dumps(evidence).encode())
        self.assertIn('`CARE04` · `timeout`', summary)
        self.assertIn('`report.json` in artifact', summary)
        return verify(self.artifact)

    def assert_capture_rejected(self):
        self.assertEqual(set(self.capture_failure()), {'report.json'})
        report = json.loads((self.artifact / 'report.json').read_text(encoding='utf-8'))
        self.assertNotIn('browserFailureScreenshots', report)

    @unittest.skipUnless(os.name == 'posix', 'Browser capture export runs on POSIX')
    def test_exports_regular_capture(self):
        screenshots = self.browser / 'out' / 'screenshots'
        screenshots.mkdir(parents=True)
        (screenshots / 'care-failure.png').write_bytes(PNG_SIGNATURE)
        exported = 'failure-CARE/screenshots/CARE04-1.png'
        self.assertEqual(set(self.capture_failure()), {'report.json', exported})
        self.assertEqual((self.artifact / exported).read_bytes(), PNG_SIGNATURE)

    @unittest.skipUnless(os.name == 'posix', 'Browser capture export runs on POSIX')
    def test_rejects_link_to_external_capture(self):
        screenshots = self.browser / 'out' / 'screenshots'
        screenshots.mkdir(parents=True)
        outside = self.root / 'external.png'
        outside.write_bytes(PNG_SIGNATURE)
        (screenshots / 'care-failure.png').symlink_to(outside)
        self.assert_capture_rejected()

    @unittest.skipUnless(os.name == 'posix', 'Browser capture export runs on POSIX')
    def test_rejects_hard_link_to_external_capture(self):
        screenshots = self.browser / 'out' / 'screenshots'
        screenshots.mkdir(parents=True)
        outside = self.root / 'external.png'
        outside.write_bytes(PNG_SIGNATURE)
        os.link(outside, screenshots / 'care-failure.png')
        self.assert_capture_rejected()

    @unittest.skipUnless(os.name == 'posix', 'Browser capture export runs on POSIX')
    def test_rejects_linked_capture_parents(self):
        out = self.browser / 'out'
        outside = self.root / 'external'
        (outside / 'screenshots').mkdir(parents=True)
        (outside / 'screenshots' / 'care-failure.png').write_bytes(PNG_SIGNATURE)
        with self.subTest(component='out'):
            out.symlink_to(outside, target_is_directory=True)
            self.assert_capture_rejected()
        out.unlink()
        out.mkdir()
        with self.subTest(component='screenshots'):
            self.artifact = self.root / 'export-screenshots' / 'browser'
            (out / 'screenshots').symlink_to(outside / 'screenshots', target_is_directory=True)
            self.assert_capture_rejected()

    @unittest.skipUnless(os.name == 'posix', 'Browser capture export runs on POSIX')
    def test_rejects_fifo_without_blocking(self):
        screenshots = self.browser / 'out' / 'screenshots'
        screenshots.mkdir(parents=True)
        os.mkfifo(screenshots / 'care-failure.png')

        def deadline(*_):
            self.fail('Capture collection blocked on a FIFO')

        original = signal.signal(signal.SIGALRM, deadline)
        signal.alarm(2)
        try:
            self.assert_capture_rejected()
        finally:
            signal.alarm(0)
            signal.signal(signal.SIGALRM, original)

    @unittest.skipUnless(os.name == 'posix', 'Browser capture export runs on POSIX')
    def test_rejects_missing_or_invalid_capture_and_keeps_diagnosis(self):
        screenshots = self.browser / 'out' / 'screenshots'
        screenshots.mkdir(parents=True)
        self.assert_capture_rejected()
        shot = screenshots / 'care-failure.png'
        shot.write_bytes(b'not a PNG')
        self.assert_capture_rejected()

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
