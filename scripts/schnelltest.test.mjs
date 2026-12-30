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

// updateSessions aus fetch.mjs, mit eigenem Stand statt data/sessions.json. fetch.mjs selbst startet beim Import den Abruf.
function sessionRunner(state, config = {}) {
  const src = readFileSync(join(root, 'scripts/fetch.mjs'), 'utf8');
  const code = src.slice(src.indexOf('async function updateSessions('), src.indexOf('// Stand eines Charakters für die Aktivität.'));
  const make = new Function('config', 'loadState', 'saveState', 'process', 'Date', `${code}\nreturn updateSessions;`);
  return (characters, now) => {
    const FakeDate = class extends Date { static now() { return now; } };
    return make(config, async () => state, async () => {}, { env: { GITHUB_ACTIONS: '1' } }, FakeDate)({ characters });
  };
}

test('eine Session zählt auch, wenn ein Spieler lange allein weiterspielt', async () => {
  const at = (s) => Date.parse(`${s}+01:00`);
  const char = (key, level, logout) => ({ key, level, lastLogin: at(logout) });
  const old = ['a', 'b', 'c', 'd', 'e'].map((k) => char(k, 35, '2026-12-21T23:00:00'));
  const state = { lastEnd: 0, levels: {}, base: {}, list: [] };
  const run = sessionRunner(state);
  await run(old, at('2026-12-22T01:00:00'));
  // Logouts vom 29.12.2026: Zwischen dem ersten und dem letzten liegen mehr als 3 Stunden.
  const now = [char('a', 37, '2026-12-30T02:22:06'), char('b', 37, '2026-12-29T23:52:23'), char('c', 37, '2026-12-29T23:14:01'), char('d', 37, '2026-12-30T01:25:53'), char('e', 37, '2026-12-29T23:14:10')];
  await run(now, at('2026-12-30T09:00:00'));
  await run(now, at('2026-12-30T09:05:00'));
  await run(now, at('2026-12-30T09:10:00'));
  assert.equal(state.list.length, 1);
  assert.deepEqual([...state.list[0].players].sort(), ['a', 'b', 'c', 'd', 'e']);
  assert.equal(state.list[0].end, at('2026-12-30T01:25:53'));
  assert.equal(state.list[0].gain, 2);
});
