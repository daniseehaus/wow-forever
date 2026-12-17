// Gildenseite: Kennzahlen, Mitglieder als sortierbare Tabelle mit Klassenfilter und Suche, aufklappbares Detail
// (3D-Modell, Ausrüstung, Talentbäume, Berufe) und der Gilden-Feed.
//
// Die Seite nutzt die Hilfen aus app.js: state, esc, ago, classColor, cardHtml, boardKpis, talentsHtml,
// Tooltips, Bänder und Bloodlust. app.js startet hier nicht selbst (siehe init dort).
// state.data zeigt auf die Gilde, state.data.characters auf ihre Mitglieder. So finden die Hilfen Namen und Klassen.

const G = {
  guild: null,
  events: [],
  sort: { key: 'level', dir: -1 },
  classes: new Set(),
  query: '',
  open: null,
  viewer: null,
  feedDays: 3,
  // Spalte je Hauptberuf (0 links, 1 rechts), siehe profSides.
  sides: new Map(),
};
// Wer länger offline ist, steht blass am Ende der Liste.
const INACTIVE_MS = 14 * 864e5;
const COLUMNS = [
  ['name', 'Name'],
  ['class', 'Klasse'],
  ['race', 'Volk'],
  ['level', 'Level'],
  ['ilvl', 'iLvl'],
  ['prof1', '<span class="lbl">Beruf 1</span><span class="lbl-s">B1</span>'],
  ['prof2', '<span class="lbl">Beruf 2</span><span class="lbl-s">B2</span>'],
  ['last', '<span class="lg">Zuletzt online</span><span class="sm">Online</span>'],
];

initGuild();

async function initGuild() {
  const optional = (f) => fetch(`${f}?t=${Date.now()}`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  const feedPromise = optional('guild-feed.json');
  // Die Navigation ist auf beiden Seiten gleich. Session und Prep gibt es auf der Startseite nur mit gemeinsamen Sessions.
  optional('sessions.json').then((s) => {
    const none = !s.list?.length;
    ['nav-rueckblick', 'nav-vorbereitung'].forEach((id) => { document.getElementById(id).hidden = none; });
  });
  const talentsPromise = fetch('talents.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  try {
    G.guild = await fetch(`guild.json?t=${Date.now()}`).then((r) => r.json());
  } catch {
    document.getElementById('foot-stamp').textContent = 'Daten fehlen';
    document.getElementById('foot-stamp').classList.add('stale');
    return;
  }

  const g = G.guild;
  state.data = { ...g, characters: g.members };
  state.chars = g.members;
  G.sides = profSides(g.members);
  document.title = `${g.name} · Gilde · WoW Forever`;
  document.querySelectorAll('.title-text').forEach((el) => { el.textContent = g.name; });
  document.getElementById('brand').textContent = g.name.toUpperCase();
  safe(renderSync);
  setInterval(() => safe(renderSync), 60000);

  // Jeder Abschnitt einzeln abgesichert (safe in app.js): Ein Fehler lässt die übrigen stehen.
  [setupNav, setupGuild3d, renderGuildKpis, renderFilters, renderRoster, renderGuildFeed, setupReveal].forEach((fn) => safe(fn));
  document.body.classList.add('ready');
  safe(setupBloodlust);

  feedPromise.then((feed) => {
    G.events = feed.events ?? [];
    safe(renderGuildFeed);
  });
  talentsPromise.then((talents) => {
    state.talents = talents.classes ?? {};
    document.querySelectorAll('.gd .talent-content').forEach((el) => {
      el.innerHTML = talentsHtml(charByKey(el.dataset.key));
      el.querySelectorAll('img').forEach(imgFallback);
      focusMainTree(el);
    });
  });

  // Escape schließt das offene Detail. Der Fokus geht zurück auf die Zeile.
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !G.open) return;
    const key = G.open;
    closeDetail();
    document.querySelector(`tr[data-key="${CSS.escape(key)}"]`)?.focus();
  });
}

// ---------------------------------------------------------------------------
// Kennzahlen

function renderGuildKpis() {
  const all = G.guild.members;
  const ok = all.filter((m) => m.level);
  const avg = ok.length ? ok.reduce((s, m) => s + m.level, 0) / ok.length : 0;
  const max = ok.filter((m) => m.level >= (G.guild.maxLevel ?? 60)).length;
  document.getElementById('kpis').innerHTML = [
    kpi(all.length, 'Mitglieder'),
    kpi(ok.length ? fmtDec(avg) : '?', 'Ø Level'),
    kpi(max, `Auf Level ${G.guild.maxLevel ?? 60}`, max ? 'hot' : 'txt'),
  ].join('');
}

// ---------------------------------------------------------------------------
// Filter: Klassen-Icons und Suche. Berufe findet man über die Sortierung der Spalten Beruf 1 und Beruf 2.

function renderFilters() {
  const ok = G.guild.members.filter((m) => m.level);
  const classes = [...new Set(ok.map((m) => m.classId))].sort((a, b) => (M.CLASSES[a]?.name ?? '').localeCompare(M.CLASSES[b]?.name ?? ''));
  const el = document.getElementById('gfilter');
  el.innerHTML = `
    <div class="gf-classes" role="group" aria-label="Klassen">
      ${classes.map((id) => `<button type="button" class="gf-cls" data-cls="${id}" style="--cls:${M.CLASSES[id]?.color}" aria-pressed="false" title="${esc(M.CLASSES[id]?.name ?? '')}">
        <img src="${classIcon(id)}" alt="${esc(M.CLASSES[id]?.name ?? '')}"></button>`).join('')}
    </div>
    <label class="gf-search"><span class="sr">Mitglieder suchen: Name, Klasse, Volk oder Beruf</span><input id="gf-q" type="search" placeholder="Suchen" autocomplete="off"></label>`;
  el.querySelectorAll('img').forEach(imgFallback);

  el.querySelectorAll('.gf-cls').forEach((b) => b.addEventListener('click', () => {
    const id = Number(b.dataset.cls);
    if (G.classes.has(id)) G.classes.delete(id); else G.classes.add(id);
    b.setAttribute('aria-pressed', String(G.classes.has(id)));
    el.querySelector('.gf-classes').classList.toggle('some', G.classes.size > 0);
    renderRoster();
  }));
  el.querySelector('#gf-q').addEventListener('input', (e) => {
    G.query = e.target.value.trim().toLowerCase();
    renderRoster();
  });
}

// ---------------------------------------------------------------------------
// Tabelle

function renderRoster(focusSort = null) {
  closeDetail();
  const all = G.guild.members;
  const list = all.filter(visible).sort(compare);
  document.getElementById('roster-count').textContent = list.length === all.length ? `${all.length} Mitglieder` : `${list.length} von ${all.length}`;

  const head = `<thead><tr>${COLUMNS.map(([k, label]) => {
    const on = G.sort.key === k;
    return `<th class="c-${k}" aria-sort="${on ? (G.sort.dir < 0 ? 'descending' : 'ascending') : 'none'}"><button type="button" data-sort="${k}">${label}${on ? `<i aria-hidden="true">${G.sort.dir < 0 ? '▼' : '▲'}</i>` : ''}</button></th>`;
  }).join('')}</tr></thead>`;
  // Inaktive und Mitglieder ohne Profil stehen immer unten, jede Gruppe mit eigener Trennzeile.
  // So ist klar, warum sie bei jeder Sortierung am Ende stehen.
  const SEPARATORS = { 1: `Inaktiv · länger als ${INACTIVE_MS / 864e5} Tage offline`, 2: 'Ohne Profil · noch nicht in der API' };
  let last = 0;
  const rows = list.map((m) => {
    const g = group(m);
    const sep = g !== last && SEPARATORS[g] ? `<tr class="gsep"><td colspan="${COLUMNS.length}">${SEPARATORS[g]}</td></tr>` : '';
    last = g;
    return sep + rowHtml(m);
  });
  const body = list.length
    ? rows.join('')
    : `<tr class="gempty"><td colspan="${COLUMNS.length}">Kein Mitglied passt zum Filter.</td></tr>`;

  const el = document.getElementById('roster');
  el.innerHTML = `${head}<tbody>${body}</tbody>`;
  el.querySelectorAll('img').forEach(imgFallback);
  el.querySelectorAll('th button').forEach((b) => b.addEventListener('click', () => {
    const k = b.dataset.sort;
    // Zahlen und Zeiten starten absteigend (zuletzt online: neueste zuerst), Texte aufsteigend.
    const desc = ['level', 'ilvl', 'last'].includes(k);
    G.sort = G.sort.key === k ? { key: k, dir: -G.sort.dir } : { key: k, dir: desc ? -1 : 1 };
    renderRoster(k);
  }));
  // Nach dem Sortieren bleibt der Fokus auf dem Knopf der Spalte.
  if (focusSort) el.querySelector(`th button[data-sort="${focusSort}"]`)?.focus();
  el.querySelectorAll('tr.grow-m[data-key]').forEach((tr) => {
    tr.addEventListener('click', (e) => { if (!e.target.closest('a')) toggleDetail(tr.dataset.key); });
    tr.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      toggleDetail(tr.dataset.key);
    });
  });
}

// Die Suche findet Name, Klasse, Volk und Berufe.
function visible(m) {
  if (G.classes.size && !G.classes.has(m.classId)) return false;
  if (!G.query) return true;
  const text = [fullName(m), m.className, m.race, ...(m.professions ?? []).map((p) => profName(p.name))].join(' ').toLowerCase();
  return text.includes(G.query);
}

function isActive(m) { return !!m.level && !!m.lastLogin && Date.now() - m.lastLogin < INACTIVE_MS; }

// Gruppe in der Tabelle: 0 aktiv, 1 inaktiv, 2 ohne Profil.
function group(m) { return !m.level ? 2 : isActive(m) ? 0 : 1; }

// Aktive zuerst, dann Inaktive, zuletzt Mitglieder ohne Profil. Innerhalb der Gruppe gilt die gewählte Spalte.
function compare(a, b) {
  const g = group(a) - group(b);
  if (g) return g;
  const va = sortValue(a);
  const vb = sortValue(b);
  // Berufe: ohne Beruf immer unten, im selben Beruf immer der höchste Skill zuerst. Die Richtung dreht nur die Reihenfolge der Berufe.
  if (va?.prof !== undefined) {
    if (!va.prof || !vb.prof) return !va.prof - !vb.prof || fullName(a).localeCompare(fullName(b), 'de');
    return va.prof.localeCompare(vb.prof, 'de') * G.sort.dir || vb.skill - va.skill || fullName(a).localeCompare(fullName(b), 'de');
  }
  const r = typeof va === 'string' ? va.localeCompare(vb, 'de') : (va ?? -1) - (vb ?? -1);
  return r * G.sort.dir || fullName(a).localeCompare(fullName(b), 'de');
}

function sortValue(m) {
  switch (G.sort.key) {
    case 'name': return fullName(m);
    case 'class': return m.className ?? '';
    case 'race': return m.race ?? '';
    case 'level': return m.level ?? null;
    case 'ilvl': return m.equippedIlvl ?? null;
    // Gruppiert nach Beruf (alphabetisch), im selben Beruf der höchste Skill zuerst. Ohne Beruf ganz unten (siehe compare).
    case 'prof1':
    case 'prof2': {
      const p = profColumns(m)[G.sort.key === 'prof1' ? 0 : 1];
      return { prof: p ? profName(p.name) : null, skill: p?.skill ?? 0 };
    }
    case 'last': return m.lastLogin ?? null;
    default: return 0;
  }
}

function rowHtml(m) {
  const color = classColor(m);
  if (!m.level) {
    return `<tr class="grow-m missing" style="--cls:${color}">
      <td class="c-name"><span class="gname">${nameHtml(m)}</span></td>
      <td colspan="${COLUMNS.length - 1}" class="c-missing"><span data-tip="${esc(fullName(m))}\n${esc(m.error ?? 'Keine Daten')}" data-tip-plain tabindex="0">Profil noch nicht sichtbar</span></td></tr>`;
  }
  const active = isActive(m);
  const profs = profColumns(m);
  const none = !profs[0] && !profs[1];
  return `<tr class="grow-m${active ? '' : ' inactive'}" data-key="${esc(m.key)}" tabindex="0" aria-expanded="false" aria-label="${esc(fullName(m))}, Details aufklappen" style="--cls:${color}">
    <td class="c-name"><span class="gname">${nameHtml(m)}</span>${m.stale ? '<small class="gstale">alter Stand</small>' : ''}</td>
    <td class="c-class"><span class="gclass"><img src="${classIcon(m.classId)}" alt="" loading="lazy"><span>${esc(m.className ?? '')}</span></span></td>
    <td class="c-race">${esc(m.race ?? '')}</td>
    <td class="c-level"><b>${m.level}</b></td>
    <td class="c-ilvl">${m.equippedIlvl ?? '?'}</td>
    <td class="c-prof c-prof1">${profs[0] ? profCell(profs[0]) : none ? '<span class="gnone">keiner</span>' : ''}</td>
    <td class="c-prof c-prof2">${profs[1] ? profCell(profs[1]) : ''}</td>
    <td class="c-last"${m.lastLogin ? ` title="${esc(`${fmtDay(m.lastLogin)}, ${fmtTime(m.lastLogin)}`)}"` : ''}>${m.lastLogin ? ago(m.lastLogin) : '?'}</td>
  </tr>`;
}

// Ein Hauptberuf je Spalte: Icon, Name, Skill / Maximum und Fortschrittsbalken in Klassenfarbe.
function profCell(p) {
  const name = profName(p.name);
  const pct = p.max ? Math.min(100, Math.round(((p.skill ?? 0) / p.max) * 100)) : 0;
  // title statt data-tip: Der Tooltip von app.js fängt den Klick ab, die Zeile soll aber aufklappen.
  return `<span class="gprof" title="${esc(`${name} ${p.skill ?? '?'} / ${p.max ?? '?'}`)}">
    <img src="https://wow.zamimg.com/images/wow/icons/small/${FEED_ICONS.prof[name] ?? 'inv_misc_note_01'}.jpg" alt="${esc(name)}" loading="lazy"><span class="pn">${esc(name)}</span><b>${p.skill ?? '?'}<small> / ${p.max ?? '?'}</small></b>
    <i class="bar"><i style="width:${pct}%"></i></i></span>`;
}

// Hauptberufe, der höhere Skill zuerst.
function primaries(m) { return (m.professions ?? []).filter((p) => p.kind === 'primary').sort((a, b) => (b.skill ?? 0) - (a.skill ?? 0)); }

const GATHERING = new Set(['Mining', 'Herbalism', 'Skinning']);

// Jeder Hauptberuf bekommt eine feste Spalte, damit er in der Tabelle möglichst nur in einer Spalte steht.
// Die Seite probiert alle Aufteilungen der vorhandenen Berufe aus (9 Berufe, höchstens 512) und wählt die beste:
// 1. möglichst kein Mitglied mit beiden Berufen in derselben Spalte,
// 2. Sammelberufe links,
// 3. möglichst wenige Herstellungsberufe links.
function profSides(members) {
  const lists = members.map((m) => primaries(m).map((p) => p.name));
  const names = [...new Set(lists.flat())].sort();
  const count = (n) => lists.filter((l) => l.includes(n)).length;
  let best = 0;
  let bestScore = Infinity;
  for (let mask = 0; mask < 1 << names.length; mask++) {
    const side = (n) => (mask >> names.indexOf(n)) & 1;
    let score = 0;
    for (const l of lists) if (l.length === 2 && side(l[0]) === side(l[1])) score += 1000;
    for (const n of names) score += GATHERING.has(n) ? side(n) * 100 * count(n) : (1 - side(n)) * count(n);
    if (score < bestScore) { bestScore = score; best = mask; }
  }
  return new Map(names.map((n, i) => [n, (best >> i) & 1]));
}

// Die beiden Tabellenspalten eines Mitglieds: [links, rechts], leere Spalte als null.
// Gehören beide Berufe in dieselbe Spalte, steht der Sammelberuf links, sonst der höhere Skill.
function profColumns(m) {
  const ps = primaries(m);
  const side = (p) => G.sides.get(p.name) ?? 1;
  if (ps.length === 1) return side(ps[0]) ? [null, ps[0]] : [ps[0], null];
  const [a, b] = ps;
  if (!a) return [null, null];
  if (side(a) !== side(b)) return side(a) ? [b, a] : [a, b];
  return GATHERING.has(b.name) && !GATHERING.has(a.name) ? [b, a] : [a, b];
}

// ---------------------------------------------------------------------------
// Detail: Klick auf eine Zeile klappt darunter Modell, Ausrüstung, Berufe und Talentbäume auf.
// Es ist immer nur ein Detail offen. So läuft höchstens ein 3D-Modell.

function toggleDetail(key) {
  const same = G.open === key;
  closeDetail();
  if (same) return;
  const m = charByKey(key);
  const tr = document.querySelector(`tr[data-key="${CSS.escape(key)}"]`);
  if (!m.level || !tr) return;
  G.open = key;
  tr.classList.add('open');
  tr.setAttribute('aria-expanded', 'true');
  const row = document.createElement('tr');
  row.className = 'gdetail';
  row.innerHTML = `<td colspan="${COLUMNS.length}">${detailHtml(m)}</td>`;
  tr.after(row);
  row.querySelectorAll('img').forEach(imgFallback);
  focusMainTree(row);
  window.$WowheadPower?.refreshLinks?.();
  mountDetail3d(m, row.querySelector('.gd-stage'));
  // Die Zeile bleibt oben im Bild, das Detail klappt darunter auf.
  const top = tr.getBoundingClientRect().top;
  if (top < 90 || top > innerHeight * 0.6) tr.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeDetail() {
  if (G.viewer) {
    window.Model3D.destroy(G.viewer);
    state.tileViewers = state.tileViewers.filter((v) => v !== G.viewer);
    G.viewer = null;
  }
  hideTip();
  document.querySelectorAll('tr.gdetail').forEach((r) => r.remove());
  document.querySelectorAll('tr.grow-m.open').forEach((r) => { r.classList.remove('open'); r.setAttribute('aria-expanded', 'false'); });
  G.open = null;
}

// Links Porträt, darunter Werte und Berufe. Rechts Kopf, Kennzahlen und Ausrüstung. Darunter über die ganze Breite die Talentbäume.
function detailHtml(m) {
  const items = new Map((m.items ?? []).map((i) => [i.slot, i]));
  const sets = countSets(m.items ?? []);
  const role = M.ROLES[m.role] ?? M.ROLES.DAMAGE;
  const slots = boardSlots(items);
  const maxIlvl = Math.max(1, ...(m.items ?? []).map((i) => i.ilvl ?? 0));
  const profs = profRows(m);
  const pets = petRows(m);
  const stats = statRows(m.stats);
  return `<div class="gd" style="--cls:${classColor(m)}">
    <div class="gd-top">
      <aside class="gd-side">
        <div class="gd-stage">${stageFxHtml()}${stageImg(m)}</div>
        ${stats ? `<div class="gd-sec"><span class="gd-label">Werte</span><dl class="gd-stats">${stats}</dl></div>` : ''}
        ${profs ? `<div class="gd-sec"><span class="gd-label">Berufe</span><div class="gd-profs">${profs}</div></div>` : ''}
        ${pets ? petSec(pets) : ''}
      </aside>
      <div class="gd-main">
        <div class="lo-head">
          <div>
            <h2>${esc(m.name)}${m.surname ? ` <span class="surname">${esc(m.surname)}</span>` : ''}</h2>
            <p>${esc(m.race || '')} · ${esc(m.spec || '')} ${esc(m.className || '')}</p>
          </div>
          <div class="chips">
            <span class="chip role-chip">${role.label}</span>
            <span class="chip lv">Level ${m.level}</span>
            ${m.lastLogin ? `<span class="chip">Aktiv ${ago(m.lastLogin)}</span>` : ''}
          </div>
        </div>
        ${xpBarHtml(m)}
        ${boardKpis(m, items, sets)}
        <div class="board">${slots.map(([s, l]) => cardHtml(items.get(s), l, maxIlvl)).join('')}</div>
      </div>
    </div>
    <div class="talent-content" data-key="${esc(m.key)}">${talentsHtml(m)}</div>
  </div>`;
}

// Das Modell lädt mit Vorrang. Bis es fertig ist, zeigt die Bühne den Loading-Balken über dem 2D-Render.
async function mountDetail3d(m, stage) {
  if (!state.use3d || !m.model || !stage) return;
  stage.classList.add('loading-3d');
  const band = loadingBand(stage);
  const box = document.createElement('div');
  box.className = 'stage-3d';
  stage.append(box);
  try {
    const v = await window.Model3D.mount(box, m.model, G.guild.modelEnv || 'classic', { priority: true });
    if (!document.body.contains(box) || G.open !== m.key) { window.Model3D.destroy(v); return; }
    v.charKey = m.key;
    G.viewer = v;
    state.tileViewers.push(v);
    if (document.body.classList.contains('lust')) fight(v);
    stage.querySelector('img.render, img.stage-icon')?.remove();
  } catch (err) {
    box.remove();
    if (document.body.contains(stage)) console.warn('3D nicht verfügbar:', err.message);
  } finally {
    stage.classList.remove('loading-3d');
    hideBand(band);
  }
}

// Gleiche Regel wie auf der Startseite (want3d in app.js). Der Schalter baut nur das offene Detail neu auf.
function setupGuild3d() {
  const btn = document.getElementById('toggle-3d');
  const sync = () => { btn.textContent = state.use3d ? '3D an' : '3D aus'; btn.setAttribute('aria-pressed', String(state.use3d)); };
  const apply = (on) => {
    if (on === state.use3d) return;
    state.use3d = on;
    sync();
    const key = G.open;
    if (key) { closeDetail(); toggleDetail(key); }
  };
  sync();
  if (!window.Model3D.supported()) { btn.disabled = true; btn.title = 'Dein Browser unterstützt kein WebGL.'; return; }
  btn.addEventListener('click', () => {
    pref3d = state.use3d ? '0' : '1';
    try { localStorage.setItem('use3d', pref3d); } catch {}
    apply(pref3d === '1');
  });
}

// ---------------------------------------------------------------------------
// Gilden-Feed wie die Aktivität des Squads (renderFeedList in app.js): Level-Ups, Items, Berufe, Erfolge,
// dazu Gründung, Beitritt und Austritt. Ränge zeigt die Seite nicht.

function renderGuildFeed() {
  const events = feedEvents(G.events);
  document.getElementById('gildenfeed').hidden = !events.length;
  if (!events.length) return;
  renderFeedList(events, {
    list: document.getElementById('gfeed'), note: document.getElementById('gfeed-note'),
    days: G.feedDays, itemHtml: guildEventHtml, more: () => { G.feedDays++; renderGuildFeed(); },
  });
}

// Beitritt und Austritt gibt es nur in der Gilde. Alles andere zeigt die Gilde wie der Squad (feedItemHtml).
function guildEventHtml(e) {
  if (e.type !== 'join' && e.type !== 'leave') return feedItemHtml(e);
  const time = new Date(e.t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  // Ausgetretene stehen nicht mehr in der Liste. Ihr Name kommt aus dem Ereignis.
  const m = G.guild.members.find((x) => x.key === e.key) ?? { name: e.name ?? e.key, surname: e.surname, classId: e.classId };
  const color = classColor(m);
  const leave = e.type === 'leave';
  return `<li class="ev ev-guild${leave ? ' ev-leave' : ''}" style="--cls:${color}"><time>${time}</time><span class="ev-ico">${feedIcon(leave ? FEED_ICONS.leave : FEED_ICONS.guild)}</span><span class="ev-txt"><b class="who" style="--cls:${color}">${esc(fullName(m))}</b> ${leave ? 'verlässt die Gilde' : 'tritt der Gilde bei'}</span></li>`;
}
