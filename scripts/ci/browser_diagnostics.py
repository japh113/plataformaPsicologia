"""Project private browser results into the existing failure report and job summary."""
import json
import os
import re
import shutil
import stat
from contextlib import ExitStack
from pathlib import Path

from browser_contract import KINDS


def records(data, key):
    value = data.get(key)
    return [item for item in value if isinstance(item, dict)] if isinstance(value, list) else []


def copy_failure_capture(source, name, dest):
    if os.open not in os.supports_dir_fd:
        return False
    parts = source.parts[1:] if source.anchor else source.parts
    if '..' in parts:
        return False
    with ExitStack() as descriptors:
        # Pin each directory before opening its child. No component may be a symlink.
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        parent = os.open(source.anchor or '.', flags)
        descriptors.callback(os.close, parent)
        for part in parts:
            parent = os.open(part, flags, dir_fd=parent)
            descriptors.callback(os.close, parent)

        # Nonblocking open lets us identify a FIFO without waiting for a writer.
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
        descriptors.callback(os.close, fd)
        info = os.fstat(fd)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            return False
        with os.fdopen(fd, 'rb', closefd=False) as image:
            if image.read(8) != b'\x89PNG\r\n\x1a\n':
                return False
            image.seek(0)
            dest.parent.mkdir(parents=True, exist_ok=True)
            try:
                with dest.open('wb') as output:
                    shutil.copyfileobj(image, output)
            except OSError:
                dest.unlink(missing_ok=True)
                raise
    return True


def collect_failure(kind, directory, target, report):
    allowed = json.loads(Path('scripts/ci/browser-cases.json').read_text())[kind]
    case_ids = {case for case in allowed if re.fullmatch(r'[A-Z][A-Z0-9]{1,15}', case)}
    filename = 'review-data.json' if kind == 'B' else 'results.json'
    try:
        data = json.loads((directory / 'work' / filename).read_text(encoding='utf-8'))
    except (OSError, ValueError, RecursionError):
        return
    if not isinstance(data, dict):
        return

    failed = set()
    for row in records(data, 'results'):
        case, status = row.get('id'), row.get('status')
        if not isinstance(case, str) or case not in case_ids or status not in ('PASS', 'FAIL'):
            continue
        category = row.get('failureCategory')
        if category not in ('assertion', 'timeout', 'other'):
            category = 'unspecified'
        report.setdefault('browserCases', []).append({'id': case, 'status': status, 'failureCategory': category})
        if status == 'FAIL':
            failed.add(case)
    for row in records(data, 'events'):
        case, event = row.get('scenario'), row.get('kind', row.get('type'))
        expected, status = row.get('expected'), row.get('status')
        if case is not None and (not isinstance(case, str) or case not in case_ids):
            continue
        if event not in ('http', 'pageerror', 'requestfailed', 'console-error', 'console-warning') or type(expected) is not bool:
            continue
        status = status if event == 'http' and type(status) is int and 400 <= status <= 599 else None
        report.setdefault('browserEvents', []).append({'scenario': case, 'kind': event, 'expected': expected, 'status': status})
        if not expected and case is not None:
            failed.add(case)

    source = directory / 'out' / 'screenshots'
    shots = records(data, 'shots' if kind == 'B' else 'screenshots')
    for index, shot in enumerate(shots, start=1):
        case, filename = shot.get('scenario'), shot.get('file')
        if not isinstance(case, str) or case not in failed or shot.get('secretsMasked') is not True:
            continue
        if not isinstance(filename, str) or not re.fullmatch(r'(?:screenshots/)?[a-zA-Z0-9_-]+\.png', filename):
            continue
        dest = target / ('failure-' + kind) / 'screenshots' / f'{case}-{index}.png'
        try:
            if not copy_failure_capture(source, Path(filename).name, dest):
                continue
        except OSError:
            continue
        report.setdefault('browserFailureScreenshots', []).append(str(dest.relative_to(target)))


def write_failure_summary(path, kind, report, sealed):
    if not path:
        return
    cases = report.get('browserCases', [])
    events = report.get('browserEvents', [])
    rows = [(case['id'], case['failureCategory'], None) for case in cases if case['status'] == 'FAIL']
    rows.extend((event['scenario'], 'unexpected-' + event['kind'], event['status'])
                for event in events if not event['expected'])
    rows = list(dict.fromkeys(rows))
    lines = ['## Chromium failure', '']
    if kind in KINDS:
        lines += [f'Suite: `{kind}`', '']
    for case, category, status in rows[:40]:
        scenario = f'`{case}` · ' if case else ''
        http = f' · HTTP {status}' if status is not None else ''
        lines.append(f'- {scenario}`{category}`{http}')
    if not rows:
        lines.append('- No structured scenario failure was available.')
    if len(rows) > 40:
        lines.append('- Additional entries are in the component report when available.')
    identity = report['identity']
    run, attempt, sha = (identity[key] for key in ('run', 'attempt', 'sha'))
    if sealed and re.fullmatch(r'[0-9]+-[0-9]+-[0-9a-f]{40}', f'{run}-{attempt}-{sha}'):
        lines += ['', f'Evidence: `report.json` in artifact `ci-browser-{run}-{attempt}-{sha}`.']
    try:
        with Path(path).open('a', encoding='utf-8') as summary:
            summary.write('\n'.join(lines) + '\n')
    except OSError:
        print('Browser job summary unavailable')
