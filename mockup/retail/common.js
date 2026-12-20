// Gemeinsamer Code der Mockup-Seiten (index.html und vergleich.html): Waffen, eigenes Aussehen, Editor-Daten, Drehen.
// Beide Seiten teilen die Speicher im Browser (eigenes Aussehen, Waffenwahl, Helm), eine Änderung gilt auf beiden.

const CLASS_COLOR = { 1: 'var(--warrior)', 2: 'var(--paladin)', 6: 'var(--dk)', 7: 'var(--shaman)' };
const ANIMS = [['Stand', 'Stehen'], ['EmoteDance', 'Tanzen'], ['EmoteRoar', 'Brüllen'], ['EmoteFlex', 'Posen'], ['EmoteCheer', 'Jubeln'], ['Run', 'Laufen'], ['AttackUnarmed', 'Angriff']];
const FACTION = { ALLIANCE: 'Allianz', HORDE: 'Horde' };
const factionTag = (r) => `<span class="fr">${(r.factions ?? []).map((f) => `<i class="${f}">${FACTION[f] ?? f}</i>`).join('')}</span>`;
const isOwnRace = (c, r) => r.id === c.race || (r.also ?? []).includes(c.race);

// Eigenes Aussehen je Charakter und Rasse ('Name|Rasse' → { optionId: choiceId }), aus dem Editor. Bleibt über ein Neuladen erhalten.
const custom = (() => { try { return JSON.parse(localStorage.getItem('mockup-aussehen') ?? '{}'); } catch { return {}; } })();
const customKey = (c, r) => `${c.name}|${r.name}`;
const saveCustom = () => localStorage.setItem('mockup-aussehen', JSON.stringify(custom));

// Waffen zum Ausprobieren statt der getragenen: [Name, [[Slot, Display-ID], ...], Herkunft].
// Display-IDs aus den Spieldaten (ItemModifiedAppearance, ItemAppearance, Artefakt-Tabellen von wago.tools).
// Doomhammer: Artefakt der Verstärker-Schamanen (Legion), Haupthand Item 128819, Nebenhand Fury of the Stonemother
// Item 128873. Je Set Haupt- und Nebenhand mit demselben Modifier. Herkunft laut warcraft.wiki.gg (Stand Oktober 2025).
// Slot 13 Haupthand, 22 Nebenhand, 17 Zweihand. Die erste Wahl gilt als Standard, „Original“ zeigt die getragenen Waffen.
const WEAPONS = {
  Gluzanda: [
    ['Doomhammer · Zandalar Champion', [[13, 153942], [22, 158057]], 'Artefakt-Aussehen „Hidden“ (Legion): The Warmace of Shirvallah finden, Farbvarianten über 30 Legion-Dungeons, 200 Weltquests, 1.000 getötete Spieler.'],
    ["Doomhammer · Blackhand's Fate", [[13, 152637], [22, 158066]], 'Artefakt-Aussehen „War-torn“ (Legion): PvP, Ehrenstufe 10, 30, 50 und 80.'],
    ["Doomhammer · Legion's Doom", [[13, 152625], [22, 158072]], 'Artefakt-Aussehen „Valorous“ (Legion): Questreihe Balance of Power, Farbvarianten über Weltbosse, Mythisch+ 15 und Glory of the Legion Hero.'],
  ],
  Bigbonks: [
    ["Fyr'alath the Dreamrender", [[17, 670081]], 'Legendäre Zweihandaxt (Dragonflight): Beute von Fyrakk in Amirdrassil, danach Questreihe „The Shadowflame Axe“. Nur Krieger, Paladin und Todesritter.'],
    ['Gorehowl', [[17, 677854]], ''],
    ['Gorehowl, Might of the Warchief', [[17, 671874]], ''],
    ["Xal'atoh, Desecrated Image of Gorehowl", [[17, 124225]], ''],
    ['Shadowmourne', [[17, 184920]], ''],
  ],
};
const WEAPON_SLOTS = [13, 14, 15, 17, 21, 22, 23, 26];
const weaponChoice = (() => { try { return JSON.parse(localStorage.getItem('mockup-waffen-2') ?? '{}'); } catch { return {}; } })();
// Index in WEAPONS oder -1 für die getragenen Waffen.
const weaponOf = (c) => (WEAPONS[c.name] ? weaponChoice[c.name] ?? 0 : -1);
function saveWeapon(c, i) {
  weaponChoice[c.name] = i;
  localStorage.setItem('mockup-waffen-2', JSON.stringify(weaponChoice));
}
// Ausrüstung mit der gewählten Waffe, wahlweise ohne Helm (Slot 1).
function gearOf(c, noHelm) {
  let items = c.items;
  const w = weaponOf(c);
  if (w >= 0) items = items.filter(([slot]) => !WEAPON_SLOTS.includes(slot)).concat(WEAPONS[c.name][w][1]);
  return noHelm ? items.filter(([slot]) => slot !== 1) : items;
}

// Daten der Rasse für das Aussehen (Wowhead, meta/charactercustomization/<ChrModel>.json).
const custCache = new Map();
function customMeta(model) {
  if (!custCache.has(model)) {
    custCache.set(model, fetch(`modelviewer/live/meta/charactercustomization/${model}.json`).then((r) => r.json()).catch(() => null));
  }
  return custCache.get(model);
}

// Wahlen, die die Klasse im Spiel hat. ClassMask ist eine Bitmaske der Klassen (Bit Klasse - 1, -1 alle):
// 32 nur Todesritter, 32735 alle außer Todesritter. ReqType 4 ist der Platzhalter „Transmog“.
// ReqType 2 mit CustReqId 12 sind Wahlen nur für Todesritter (Hautfarben, Augenstile).
// Eine Wahl der falschen Klasse zeigt den Kopf schwarz (Augen eines Nicht-Todesritters an einem Todesritter).
function allowedChoices(o, classId) {
  const bit = 1 << (classId - 1);
  return [...(o.Choices ?? [])]
    .filter((ch) => ch.ReqType !== 4)
    .filter((ch) => ch.ClassMask == null || ch.ClassMask === -1 || (ch.ClassMask & bit))
    .filter((ch) => !(ch.ReqType === 2 && ch.CustReqId === 12) || classId === 6)
    .sort((a, b) => a.OrderIndex - b.OrderIndex);
}

// Optionen für das Modell: original (aus dem Spiel), default (je Option die erste Wahl),
// random (zufällige Wahl) oder custom (aus dem Editor).
async function optionsFor(c, r, look) {
  if (look === 'original') return c.options;
  const meta = await customMeta(r.model);
  const saved = look === 'custom' ? custom[customKey(c, r)] ?? {} : {};
  const out = [];
  for (const o of meta?.Options ?? []) {
    const choices = allowedChoices(o, c.classId);
    if (!choices.length) continue;
    const keep = choices.find((ch) => ch.Id === saved[o.Id]);
    const pick = keep ?? choices[look === 'random' ? Math.floor(Math.random() * choices.length) : 0];
    out.push({ optionId: o.Id, choiceId: pick.Id });
  }
  return out;
}

// Wowhead lädt ein Modell über die ChrModel-ID, Model3D rechnet sie als race * 2 - 1 + gender.
// Darum geht hier (model + 1) / 2 als race hinein, mit gender 0 (männlich).
const modelFor = (r, options, items) => ({ race: (r.model + 1) / 2, gender: 0, options, items });

// Drehen mit der Maus: Der Wowhead-Viewer hört Mausbewegungen nur für einen Viewer ab (ein gemeinsamer Handler am
// Dokument). Bei mehreren Figuren drehte sich darum keine. Hier dreht jede Figur selbst, der Viewer bekommt den Klick nicht.
// onTurn bekommt die Änderung des Winkels seit dem Start des Ziehens (für gemeinsames Drehen).
function attachRotate(box, getViewer, onTurn) {
  const stop = (e) => e.stopPropagation();
  box.addEventListener('mousedown', stop, true);
  box.addEventListener('touchstart', stop, true);
  box.addEventListener('pointerdown', (e) => {
    const r = getViewer()?.renderer;
    if (!r || e.button !== 0) return;
    const x0 = e.clientX, az0 = r.azimuth;
    box.setPointerCapture(e.pointerId);
    onTurn?.('start');
    const move = (ev) => { const d = -(ev.clientX - x0) * 0.01; r.azimuth = az0 + d; onTurn?.(d); };
    const up = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
  });
  box.style.touchAction = 'pan-y';
  box.style.cursor = 'grab';
}
