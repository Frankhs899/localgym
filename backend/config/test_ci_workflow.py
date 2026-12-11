"""Contract tests for the CI workflow and its feature doc (issue #2, S3-S5).

The workflow is the only place that decides whether `main` can take a change,
and no Python module imports it: an edit that narrows a trigger, renames a job
or drops the concurrency group breaks delivery without breaking a single
other test. These tests read `.github/workflows/ci.yml` and
`odd/tasks/ci-basico.md` straight from disk and pin the contract they encode,
so such an edit fails here, naming the file and the reason.

Only the keys the contract needs are parsed, by indentation: the project ships
no YAML library on purpose (`backend/requirements.txt` is the runtime set) and
these tests pin what the owner decided, not YAML in general. Precedent for
reading repository files from a test: `SingleProcessServingConfigTests` in
`config/tests.py`.
"""

from pathlib import Path

from django.conf import settings as django_settings
from django.test import SimpleTestCase

# Repo root, taken from the backend settings exactly like the existing
# repository-file test does (`SingleProcessServingConfigTests`).
REPO_ROOT = Path(django_settings.BASE_DIR).parent
WORKFLOW_REL = '.github/workflows/ci.yml'
DOC_REL = 'odd/tasks/ci-basico.md'
WORKFLOW_PATH = REPO_ROOT / WORKFLOW_REL
DOC_PATH = REPO_ROOT / DOC_REL

# S3 as amended by L4: `push` stays limited to dev and main, while every PR
# runs CI regardless of its base branch, so `pull_request` must stay a bare
# key with no filter under it.
PUSH_BRANCHES = ['dev', 'main']

# S4: one in-flight run per ref, superseded runs cancelled.
CONCURRENCY_CONTRACT = {
    'group': '${{ github.workflow }}-${{ github.ref }}',
    'cancel-in-progress': 'true',
}

# S5: `main` requires exactly these check-run names, which are the job ids.
JOB_IDS = ['backend', 'frontend']

# S3, verbatim from the issue #2 criterion: the amendment (L4) is recorded in
# the Log instead of rewriting this text, so the text itself must survive.
S3_CRITERION = (
    'El workflow corre en push a `dev`, en PRs hacia `dev`, y en pushes y '
    'PRs hacia `main`.'
)


def _read(path):
    return path.read_text(encoding='utf-8').splitlines()


def _significant(lines):
    """Yield `(indent, text)` for every line that carries YAML.

    Blank lines and comment lines are skipped: a comment cannot narrow a
    trigger, so it must never make a contract assertion fail.
    """
    for raw in lines:
        text = raw.rstrip()
        stripped = text.strip()
        if not stripped or stripped.startswith('#'):
            continue
        yield len(text) - len(text.lstrip(' ')), text


def _nested(lines, key, indent):
    """Yield the `(indent, text)` lines nested under a `key:` line at `indent`.

    Returns `None` when no `key:` line exists at that indentation, and `[]`
    when the key is present and bare (nothing nested under it).
    """
    significant = list(_significant(lines))
    for position, (line_indent, text) in enumerate(significant):
        if line_indent != indent or text.strip() != f'{key}:':
            continue
        nested = []
        for later_indent, later_text in significant[position + 1:]:
            if later_indent <= indent:
                break
            nested.append((later_indent, later_text))
        return nested
    return None


def _mapping(nested):
    """Return `{key: raw value}` for the direct children of a block."""
    if not nested:
        return {}
    children_indent = min(indent for indent, _ in nested)
    mapping = {}
    for indent, text in nested:
        if indent != children_indent:
            continue
        key, _, value = text.strip().partition(':')
        mapping[key.strip()] = value.strip()
    return mapping


def _list_values(nested, key):
    """Return the values of `key:` in a block as a list.

    Accepts both flow and block style (`branches: [dev, main]` and a
    `branches:` key followed by `- dev` lines), so re-formatting a list that
    means the same thing does not fail the contract. Returns `None` when the
    block has no such key.
    """
    for position, (indent, text) in enumerate(nested):
        name, _, value = text.strip().partition(':')
        if name.strip() != key:
            continue
        value = value.strip()
        if value.startswith('[') and value.endswith(']'):
            inner = value[1:-1]
            return [item.strip().strip('\'"') for item in inner.split(',') if item.strip()]
        items = []
        for later_indent, later_text in nested[position + 1:]:
            if later_indent <= indent:
                break
            item = later_text.strip()
            if item.startswith('- '):
                item = item[2:]
            items.append(item.strip().strip('\'"'))
        return items
    return None


def _section(lines, heading):
    """Return the lines under a markdown `## heading`, or None when it is gone."""
    start = None
    for index, line in enumerate(lines):
        if start is not None and line.startswith('## '):
            return lines[start:index]
        if line.rstrip() == heading:
            start = index + 1
    return lines[start:] if start is not None else None


def _entry(lines, marker):
    """Return one list item's text, whitespace-normalized, or None.

    The item runs from the line starting with `marker` to the next list item.
    Normalizing keeps the assertion about the content, not about where the
    paragraph happens to wrap.
    """
    for index, line in enumerate(lines):
        if not line.startswith(marker):
            continue
        chunk = [line]
        for later in lines[index + 1:]:
            if later.startswith('- '):
                break
            chunk.append(later)
        return ' '.join(' '.join(chunk).split())
    return None


class CiWorkflowContractTests(SimpleTestCase):
    """The workflow shape the delivery contract depends on (S3, S4, S5)."""

    def setUp(self):
        super().setUp()
        self.lines = _read(WORKFLOW_PATH)

    def test_pull_request_trigger_has_no_filters(self):
        nested = _nested(self.lines, 'pull_request', indent=2)
        self.assertIsNotNone(
            nested,
            msg=(
                f'{WORKFLOW_REL}: the `on:` block no longer declares a bare '
                f'`pull_request:` key. S3 as amended by L4 requires CI on every '
                f'pull request, which is written as `pull_request:` with nothing '
                f'nested under it.'
            ),
        )
        filters = [text.strip() for _, text in nested]
        self.assertEqual(
            filters,
            [],
            msg=(
                f'{WORKFLOW_REL}: `pull_request:` must stay a bare key with no '
                f'child keys, but it now carries {filters}. Any '
                f'child (`branches`, `paths`, `types`, ...) narrows the trigger, '
                f'so PRs outside the filter stop getting checks and the required '
                f'checks on `main` never report (S3 + L4, owner decision '
                f'2026-12-11).'
            ),
        )

    def test_push_trigger_stays_limited_to_dev_and_main(self):
        nested = _nested(self.lines, 'push', indent=2)
        self.assertIsNotNone(
            nested,
            msg=(
                f'{WORKFLOW_REL}: the `on:` block no longer declares a `push:` '
                f'trigger. S3 requires CI on pushes to `dev` and `main`.'
            ),
        )
        self.assertEqual(
            sorted(_mapping(nested)),
            ['branches'],
            msg=(
                f'{WORKFLOW_REL}: `push:` must filter on `branches` only; any '
                f'other child (`paths`, `types`, `tags`, ...) narrows pushes and '
                f'lets a push to `dev` or `main` land without CI (S3).'
            ),
        )
        self.assertEqual(
            _list_values(nested, 'branches'),
            PUSH_BRANCHES,
            msg=(
                f'{WORKFLOW_REL}: `push.branches` must stay exactly '
                f'{PUSH_BRANCHES}: dropping `main` leaves the protected branch '
                f'untested after merge, dropping `dev` lets integration break '
                f'without a run, and adding a branch widens CI beyond the branch '
                f'strategy (S3).'
            ),
        )

    def test_concurrency_group_cancels_superseded_runs_per_ref(self):
        nested = _nested(self.lines, 'concurrency', indent=0)
        self.assertIsNotNone(
            nested,
            msg=(
                f'{WORKFLOW_REL}: no top-level `concurrency:` block any more. S4 '
                f'requires one group per ref so a superseded push/PR run is '
                f'cancelled instead of piling up duplicate runs.'
            ),
        )
        self.assertEqual(
            _mapping(nested),
            CONCURRENCY_CONTRACT,
            msg=(
                f'{WORKFLOW_REL}: `concurrency:` must stay exactly '
                f'{CONCURRENCY_CONTRACT}. The group keys on the workflow name and '
                f'the ref (one in-flight run per branch/PR), and '
                f'`cancel-in-progress: true` is what stops duplicate runs of the '
                f'same ref; a different group or a false value leaves stale runs '
                f'competing with the current one (S4).'
            ),
        )

    def test_job_ids_are_exactly_the_names_required_on_main(self):
        # Why this matters: a job id doubles as its check-run name, and the
        # required status checks on `main` reference the ids "backend" and
        # "frontend" (S5). Renaming a job, adding a display `name:`, or adding
        # an extra job leaves `main` waiting forever for a check that never
        # reports ("Expected — Waiting for status to be reported") while the
        # run itself is green, so the failure is silent until a PR cannot merge.
        nested = _nested(self.lines, 'jobs', indent=0)
        self.assertIsNotNone(
            nested,
            msg=f'{WORKFLOW_REL}: no top-level `jobs:` block any more; the CI jobs are gone.',
        )
        self.assertEqual(
            sorted(_mapping(nested)),
            JOB_IDS,
            msg=(
                f'{WORKFLOW_REL}: the job ids must stay exactly {JOB_IDS}. Those '
                f'names are the required status checks on `main` (S5): any other '
                f'id leaves `main` waiting for a check that never reports.'
            ),
        )

    def test_workflow_name_is_unchanged(self):
        names = [
            text.strip()
            for indent, text in _significant(self.lines)
            if indent == 0 and text.strip().startswith('name:')
        ]
        self.assertEqual(
            names,
            ['name: CI'],
            msg=(
                f'{WORKFLOW_REL}: the top-level `name:` must stay `CI`. The '
                f'concurrency group is built from `${{{{ github.workflow }}}}` '
                f'(S4), so renaming the workflow changes the group and in-flight '
                f'runs of the same ref stop cancelling each other.'
            ),
        )


class CiFeatureDocContractTests(SimpleTestCase):
    """The feature doc keeps the owner's criterion and its amendment (S3, L4)."""

    def setUp(self):
        super().setUp()
        self.lines = _read(DOC_PATH)

    def test_s3_owner_criterion_text_is_not_rewritten(self):
        specs = _section(self.lines, '## Specs')
        self.assertIsNotNone(
            specs,
            msg=f'{DOC_REL}: the `## Specs` section is gone; S3 must stay listed verbatim.',
        )
        entry = _entry(specs, '- S3')
        self.assertIsNotNone(
            entry,
            msg=(
                f'{DOC_REL}: the `- S3` spec entry is gone. S3 must stay in Specs '
                f'with the issue #2 criterion quoted verbatim; L4 amends its scope '
                f'in the Log and never rewrites it.'
            ),
        )
        self.assertIn(
            S3_CRITERION,
            entry,
            msg=(
                f'{DOC_REL}: the S3 entry no longer quotes the issue #2 criterion '
                f'verbatim. The owner\'s criterion text is the record of what was '
                f'agreed; the L4 amendment (Log) changes its scope, so the quoted '
                f'text must stay untouched.'
            ),
        )

    def test_l4_amendment_exists_and_names_s3(self):
        log = _section(self.lines, '## Log')
        self.assertIsNotNone(
            log,
            msg=f'{DOC_REL}: the `## Log` section is gone; the L4 amendment must stay recorded.',
        )
        entry = _entry(log, '- L4')
        self.assertIsNotNone(
            entry,
            msg=(
                f'{DOC_REL}: the L4 amendment is gone from the Log. It is the '
                f'owner decision that lets `pull_request:` run without a base '
                f'filter (every PR gets CI); without it the workflow looks '
                f'like it contradicts S3.'
            ),
        )
        self.assertIn(
            'S3',
            entry,
            msg=(
                f'{DOC_REL}: the L4 entry no longer names S3. The amendment is '
                f'recorded as a Log entry that explicitly amends S3, so a reader '
                f'can tell which criterion it changes.'
            ),
        )
