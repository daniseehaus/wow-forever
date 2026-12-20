// Lokale Mockup-Seite: Retail-Charaktere (Blackmoore) mit aktuellem Transmog in anderen Rassen, immer männlich.
// Zeigt je Charakter nur die Rassen, die die Klasse im Spiel spielen kann (laut Battle.net API, Retail).
//
// Aufruf:
//   node scripts/retail-mockup.mjs            Daten holen (falls nicht vorhanden) und Server starten
//   node scripts/retail-mockup.mjs --refresh  Daten neu holen, dann Server starten
//   node scripts/retail-mockup.mjs --data     nur Daten neu holen
//
// Seite: http://localhost:8090 (anderer Port mit PORT=...)
// Die Markierungen der Seite (Ja, Vielleicht, Nein je Kombi) speichert der Server in mockup/retail/auswahl.json.
// Braucht BLIZZARD_CLIENT_ID und BLIZZARD_CLIENT_SECRET in .env (Worktree oder Haupt-Checkout).
// Die 3D-Dateien holt der Server von Wowhead (wow.zamimg.com) und legt sie in .model-cache/ ab.

import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const pageDir = join(root, 'mockup/retail');
const dataFile = join(pageDir, 'data.json');
const choiceFile = join(pageDir, 'auswahl.json');
const cacheDir = join(root, '.model-cache');
const PORT = Number(process.env.PORT ?? 8090);
const REALM = 'blackmoore';
const NAMES = ['Gluzanda', 'Schmou', 'Bigbonks', 'Nyserra'];

// Rassen der Vorschau. model: ChrModel-ID des männlichen Modells bei Wowhead (meta/character/<id>.json).
// Für die meisten Rassen gilt Rasse * 2 - 1, Earthen hat ein eigenes Modell (195).
// Earthen gibt es für Allianz (85) und Horde (84), beide mit denselben Klassen.
const RACES = [
  { id: 3, name: 'Dwarf', model: 5 },
  { id: 11, name: 'Draenei', model: 21 },
  { id: 30, name: 'Lightforged Draenei', model: 59 },
  { id: 34, name: 'Dark Iron Dwarf', model: 67 },
  { id: 85, name: 'Earthen', model: 195, also: [84] },
  { id: 32, name: 'Kul Tiran', model: 63 },
  { id: 2, name: 'Orc', model: 3 },
  { id: 5, name: 'Undead', model: 9 },
  { id: 36, name: "Mag'har Orc", model: 71 },
  { id: 8, name: 'Troll', model: 15 },
  { id: 31, name: 'Zandalari Troll', model: 61 },
];

const SLOTS = {
  HEAD: 1, SHOULDER: 3, BODY: 4, CHEST: 5, WAIST: 6, LEGS: 7, FEET: 8, WRIST: 9, HAND: 10,
  WEAPON: 13, SHIELD: 14, RANGED: 15, CLOAK: 16, TWOHWEAPON: 17, TABARD: 19, ROBE: 20,
  WEAPONMAINHAND: 21, WEAPONOFFHAND: 22, HOLDABLE: 23, RANGEDRIGHT: 26,
};

if (process.argv.includes('--refresh') || process.argv.includes('--data') || !existsSync(dataFile)) await buildData();
if (!process.argv.includes('--data')) serve();

// ---------------------------------------------------------------------------

function loadEnv() {
  for (const file of [join(root, '.env'), join(root, '../../../.env')]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const i = line.indexOf('=');
      if (i > 0 && !process.env[line.slice(0, i).trim()]) process.env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  }
}

async function buildData() {
  loadEnv();
  const id = process.env.BLIZZARD_CLIENT_ID;
  const secret = process.env.BLIZZARD_CLIENT_SECRET;
  if (!id || !secret) throw new Error('BLIZZARD_CLIENT_ID und BLIZZARD_CLIENT_SECRET fehlen (.env).');
  const tok = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64'), 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  }).then((r) => r.json());
  const api = async (path, ns) => {
    const res = await fetch(`https://eu.api.blizzard.com${path}?namespace=${ns}&locale=en_US`, { headers: { Authorization: `Bearer ${tok.access_token}` } });
    if (!res.ok) throw new Error(`HTTP ${res.status} bei ${path}`);
    return res.json();
  };

  // Klassen und Fraktion je Rasse aus den Spieldaten. Earthen: Allianz und Horde zusammen.
  const races = [];
  for (const r of RACES) {
    const classes = new Set();
    const factions = new Set();
    for (const rid of [r.id, ...(r.also ?? [])]) {
      const pr = await api(`/data/wow/playable-race/${rid}`, 'static-eu');
      for (const c of pr.playable_classes ?? []) classes.add(c.id);
      if (pr.faction?.type) factions.add(pr.faction.type);
    }
    // ALLIANCE, HORDE oder beide (Earthen).
    races.push({ ...r, classes: [...classes], factions: [...factions].sort() });
  }

  const db = await loadDb2();
  const displays = new Map();
  const characters = [];
  for (const name of NAMES) {
    console.log(`Charakter ${name}`);
    const path = `/profile/wow/character/${REALM}/${name.toLowerCase()}`;
    const [ap, eq, media] = await Promise.all([
      api(`${path}/appearance`, 'profile-eu'),
      api(`${path}/equipment`, 'profile-eu').catch(() => null),
      api(`${path}/character-media`, 'profile-eu').catch(() => null),
    ]);
    const names = new Map((eq?.equipped_items ?? []).map((e) => [e.slot.type, e.transmog?.item?.name ?? e.name]));
    const items = [];
    const list = [];
    for (const it of ap.items ?? []) {
      const key = `${it.id}:${it.item_appearance_modifier_id ?? 0}`;
      if (!displays.has(key)) displays.set(key, itemDisplay(api, db, it.id, it.item_appearance_modifier_id ?? 0));
      const d = await displays.get(key);
      if (!d) continue;
      // Eine Einhandwaffe in der Nebenhand gehört auf den Nebenhand-Slot, sonst überdeckt sie die Haupthand.
      const slot = it.slot.type === 'OFF_HAND' && d[0] === 13 ? 22 : d[0];
      items.push([slot, d[1]]);
      list.push({ slot: it.slot.name, name: names.get(it.slot.type) ?? '' });
    }
    const female = ap.gender?.type === 'FEMALE';
    characters.push({
      name,
      race: ap.playable_race.id,
      raceName: ap.playable_race.name,
      className: ap.playable_class.name,
      classId: ap.playable_class.id,
      spec: ap.active_spec?.name ?? '',
      faction: ap.faction?.type,
      female,
      // Das eigene Aussehen passt nur zur eigenen Rasse und zum männlichen Modell.
      options: female ? [] : (ap.customizations ?? []).map((c) => ({ optionId: c.option.id, choiceId: c.choice.id })),
      items,
      list,
      render: media?.assets?.find((a) => a.key === 'main-raw')?.value ?? media?.assets?.find((a) => a.key === 'inset')?.value ?? null,
    });
  }
  await mkdir(pageDir, { recursive: true });
  await writeFile(dataFile, JSON.stringify({ generatedAt: new Date().toISOString(), races, characters }, null, 1) + '\n');
  console.log(`Daten geschrieben: ${dataFile}`);
}

// Display-ID eines Items für den Viewer. Retail kennt je Item mehrere Aussehen (Schwierigkeitsgrade, Farbvarianten),
// die Profil-API nennt Item und Modifier. Die Zuordnung Item + Modifier → Aussehen → Display-ID steht nur in den
// Spieltabellen ItemModifiedAppearance und ItemAppearance (wago.tools). Die Reihenfolge der appearances in der
// Item-API passt nicht zum Modifier (Brust von Gluzanda, Modifier 4 steht an Stelle 1).
async function itemDisplay(api, db, id, mod) {
  try {
    const item = await api(`/data/wow/item/${id}`, 'static-eu');
    const slot = SLOTS[item.inventory_type?.type];
    if (!slot) return null;
    const appearance = db.ima.get(`${id}:${mod}`) ?? db.ima.get(`${id}:0`) ?? item.appearances?.[0]?.id;
    const display = db.display.get(appearance);
    if (display) return [slot, display];
    if (!appearance) return null;
    const a = await api(`/data/wow/item-appearance/${appearance}`, 'static-eu');
    return a.item_display_info_id ? [slot, a.item_display_info_id] : null;
  } catch (err) {
    console.warn(`Item ${id}: ${err.message}`);
    return null;
  }
}

// Spieltabellen als CSV von wago.tools, abgelegt in .model-cache/db2/. --refresh lädt sie neu.
async function loadDb2() {
  const table = async (name) => {
    const file = join(cacheDir, 'db2', `${name}.csv`);
    if (!existsSync(file) || process.argv.includes('--refresh')) {
      console.log(`Lade Tabelle ${name}`);
      const res = await fetch(`https://wago.tools/db2/${name}/csv`, { signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`Tabelle ${name}: HTTP ${res.status}`);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, Buffer.from(await res.arrayBuffer()));
    }
    const [head, ...rows] = (await readFile(file, 'utf8')).trim().split('\n');
    const cols = head.split(',');
    return rows.map((r) => Object.fromEntries(r.split(',').map((v, i) => [cols[i], v])));
  };
  const ima = new Map();
  for (const r of await table('ItemModifiedAppearance')) ima.set(`${r.ItemID}:${r.ItemAppearanceModifierID}`, Number(r.ItemAppearanceID));
  const display = new Map();
  for (const r of await table('ItemAppearance')) display.set(Number(r.ID), Number(r.ItemDisplayInfoID));
  return { ima, display };
}

// ---------------------------------------------------------------------------

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp' };

function serve() {
  createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    try {
      if (url.pathname.startsWith('/modelviewer/live/')) return await proxy(url.pathname, req, res);
      if (url.pathname === '/auswahl') return await choices(req, res);
      // model3d.js kommt aus der Seite, damit Mockup und Seite denselben Viewer-Code nutzen.
      const file = url.pathname === '/model3d.js'
        ? join(root, 'site/model3d.js')
        : join(pageDir, normalize(url.pathname === '/' ? '/index.html' : url.pathname).replace(/^(\.\.[/\\])+/, ''));
      if (!file.startsWith(root) || !existsSync(file)) { res.statusCode = 404; return res.end(); }
      res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
      res.setHeader('Cache-Control', 'no-store');
      res.end(await readFile(file));
    } catch (err) {
      res.statusCode = 500;
      res.end(String(err));
    }
  }).listen(PORT, () => console.log(`Mockup auf http://localhost:${PORT}`));
}

// Markierungen lesen (GET) oder ganz ersetzen (PUT). Nur gültiges JSON wird gespeichert.
async function choices(req, res) {
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'PUT') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const json = JSON.parse(body);
    await writeFile(choiceFile, JSON.stringify(json, null, 1) + '\n');
    return res.end('{"ok":true}');
  }
  res.end(existsSync(choiceFile) ? await readFile(choiceFile) : '{}');
}

// Wowhead sendet keine CORS-Header. Der Server holt die Dateien darum selbst und merkt sie sich in .model-cache/.
async function proxy(path, req, res) {
  const cacheFile = join(cacheDir, normalize(path));
  if (!cacheFile.startsWith(cacheDir)) { res.statusCode = 400; return res.end(); }
  let body = existsSync(cacheFile) ? await readFile(cacheFile) : null;
  if (!body) {
    const up = await fetch(`https://wow.zamimg.com${path}`, { signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (!up?.ok) { res.statusCode = up?.status ?? 502; return res.end(); }
    body = Buffer.from(await up.arrayBuffer());
    await mkdir(dirname(cacheFile), { recursive: true });
    await writeFile(cacheFile, body);
  }
  res.setHeader('Cache-Control', 'public, max-age=86400');
  if (path.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
  else if (path.endsWith('.json')) res.setHeader('Content-Type', 'application/json');
  res.end(req.method === 'HEAD' ? undefined : body);
}
