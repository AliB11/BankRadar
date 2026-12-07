/**
 * دروازهٔ یکپارچگی ساخت: همان دو بررسی CI که «npm test» باید تضمین کند.
 *
 * چرا آزمون؟ README می‌گوید npm test دروازهٔ کیفیت است، ولی پیش‌تر
 * هم‌خوانی bundle و صحت نحو فقط در ci.yml اجرا می‌شد. اینجا هر دو تکرار
 * می‌شوند تا یک بستهٔ کهنه یا فایل با نحو شکسته پیش از کامیت دیده شود.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { buildBundle } from '../tools/build-bundle.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('data/bundle.js با فایل‌های JSON هم‌خوان است', async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'bankradar-bundle-'));
  try {
    const outFile = path.join(tmp, 'bundle.js');
    await buildBundle({ dataDir: path.join(ROOT, 'data'), outFile });
    const generated = (await fs.readFile(outFile, 'utf8')).replace(/\r\n/g, '\n');
    const committed = (await fs.readFile(path.join(ROOT, 'data/bundle.js'), 'utf8')).replace(/\r\n/g, '\n');
    assert.equal(
      committed,
      generated,
      'data/bundle.js با JSONها نمی‌خواند؛ «node tools/build-bundle.mjs» را اجرا کنید.',
    );
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test('همهٔ فایل‌های جاوااسکریپت/ماژول از نظر نحو معتبرند', async () => {
  const groups = ['assets/js', 'tools', 'tools/lib', 'tools/sources', 'scripts'];
  const files = [];
  for (const group of groups) {
    const dir = path.join(ROOT, group);
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(m?js)$/.test(entry.name)) files.push(path.join(dir, entry.name));
    }
  }
  const bad = [];
  for (const file of files) {
    const res = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    if (res.status !== 0) bad.push(`${path.relative(ROOT, file)}: ${res.stderr.trim().split('\n')[0]}`);
  }
  assert.deepEqual(bad, [], `خطای نحو:\n${bad.join('\n')}`);
});
