// Schnelltest vor dem Push: Der Abruf läuft mit Beispieldaten in einer Kopie durch, ohne Netz und ohne Zugangsdaten.
// Er fängt Programmfehler im Abruf ab (27.11.2026: Seite 12 Stunden still), prüft aber keine echten API-Daten.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

test('alle Skripte sind syntaktisch gültig', () => {
  for (const dir of ['scripts', 'site']) {
    for (const f of readdirSync(join(root, dir)).filter((x) => /\.m?js$/.test(x))) execFileSync(process.execPath, ['--check', join(root, dir, f)]);
  }
});

test('der Abruf läuft mit Beispieldaten durch', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'wow-forever-'));
  try {
    for (const p of ['scripts', 'data', 'config.json', 'package.json']) cpSync(join(root, p), join(tmp, p), { recursive: true });
    cpSync(join(root, 'site'), join(tmp, 'site'), { recursive: true, filter: (p) => !/modelviewer|renders/.test(p) });
    execFileSync(process.execPath, ['scripts/fetch.mjs', '--demo'], { cwd: tmp, stdio: 'pipe', timeout: 60000 });
    const json = (f) => JSON.parse(readFileSync(join(tmp, 'site', f), 'utf8'));
    const { characters } = json('data.json');
    assert.ok(characters.length > 0);
    assert.ok(characters.some((c) => c.level > 0 && c.items));
    assert.ok(json('sessions.json').baseline);
    assert.ok(Array.isArray(json('feed.json').events));
    assert.ok(json('guild.json').members.length > 0);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
