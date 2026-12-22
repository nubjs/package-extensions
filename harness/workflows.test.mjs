import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

import YAML from 'yaml';

const DIR = new URL('../.github/workflows/', import.meta.url);
const load = (file) => YAML.parse(readFileSync(new URL(file, DIR), 'utf8'));

test('nightly-red.yml watches every workflow that runs on a schedule', () => {
  const scheduled = readdirSync(DIR).map(load).filter((workflow) => workflow.on.schedule);
  assert.deepEqual(load('nightly-red.yml').on.workflow_run.workflows.sort(), scheduled.map((workflow) => workflow.name).sort());
});
