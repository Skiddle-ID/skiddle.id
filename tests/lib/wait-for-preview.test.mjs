// The wait-for-preview parser, against real Cloudflare bot comments. The fixtures are trimmed
// copies of actual PR comments: the new format (PR #220, 2026-12-23) and the old one the parser
// was written for. rowOutcome is the decision the CI gate hangs on.
import test from 'node:test';
import assert from 'node:assert/strict';
import { headRow, rowOutcome } from '../wait-for-preview.mjs';

// PR #220's bot comment (2026-12-23): a Status column whose link says "Deployed", a Deployment
// column with the preview URL, and the commit. No "Build:"/"Deployment:" labels.
const NEW_FORMAT = `
<table>
  <thead>
    <tr><th align="left">Worker</th><th align="left">Status</th><th align="left">Deployment</th><th align="left">Commit</th></tr>
  </thead>
  <tbody>
    <tr>
      <td><a href="https://dash.cloudflare.com/…">skiddle-id</a></td>
      <td align="center" valign="middle"><img src="…" alt=""> <a href="https://dash.cloudflare.com/…/deployments/2edc0e32-19c3-46d5-b27c-bf89e8473c6b">Deployed</a></td>
      <td><a href="https://2edc0e32-skiddle-id.skiddle.workers.dev">Preview</a></td>
      <td>6489d7c</td>
    </tr>
  </tbody>
</table>`;

// The format the parser was written for: bold "Build:"/"Deployment:" labels (synthesized; the
// live comments in that format predate the new one).
const OLD_FORMAT = `
<tr>
  <td><a href="https://abc12345-skiddle-id.skiddle.workers.dev">Preview</a></td>
  <td><b>Build:</b> Success</td>
  <td><b>Deployment:</b> Success</td>
  <td>abc1234</td>
</tr>`;

const FULL_SHA = '6489d7c0000000000000000000000000000000';

test('new-format comment: the head commit row parses and reads as deployed', () => {
  const row = headRow(NEW_FORMAT, FULL_SHA);
  assert.ok(row, 'row for the head commit is found');
  assert.equal(row.url, 'https://2edc0e32-skiddle-id.skiddle.workers.dev');
  assert.equal(rowOutcome(row), 'success');
});

test('old-format comment: still reads as deployed', () => {
  const row = headRow(OLD_FORMAT, 'abc1234000000000000000000000000000000000');
  assert.ok(row);
  assert.equal(rowOutcome(row), 'success');
});

test('a failed build reads as failed', () => {
  const row = headRow(NEW_FORMAT.replace('>Deployed<', '>Failed<'), FULL_SHA);
  assert.equal(rowOutcome(row), 'failed');
});

test('an unknown format reads as pending, not success', () => {
  assert.equal(rowOutcome({ build: '', deployment: '', status: '' }), 'pending');
});
