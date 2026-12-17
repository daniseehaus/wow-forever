# WoW Forever

## Zweck

Statische Seite mit Level, Klasse, Itemlevel und Ausrüstung der Gruppen-Charaktere.

## Stack

Node.js-Skripte, GitHub Action, GitHub Pages, Battle.net API.

## Befehle

| Zweck | Befehl |
|---|---|
| Daten holen | `npm run fetch` |
| Testdaten Squad und Gilde | `node scripts/fetch.mjs --guild-demo` (echte Mitglieder plus Beispiele, Squad mit denselben Charakteren), danach `node scripts/mirror-models.mjs` |
| Talente bauen | `npm run build-talents` (Forever-Bäume aus der Battle.net API, braucht `.env`) |
| Icons bauen | `npm run build-icons` |
| Testen | Seite: keine automatischen Tests, Prüfung von Hand: siehe `## Prüfung`. Abstimmungs-API: `python3 -m unittest discover vote-api` |
| Show zum Ergebnis | `python3 scripts/reveal-daten.py <wappen.json> --nachtrag Pavel:15=4` schreibt `site/reveal/ergebnis.json` (nicht versioniert). Zur Bekanntgabe: `git add -f site/reveal/ergebnis.json`, committen, pushen. Test schneller mit `site/reveal/?tempo=3`, direkt ins Schlussbild mit `?schluss`, nur der letzte Platz mit `?gag`, Sparmodus erzwingen mit `?sparsam`, normalen Modus mit `?voll` |
| Abstimmung lokal (beendet 12.12.) | Die Seite `site/vote/` zeigt nur noch einen Hinweis mit Link zur Show, die alte Abstimmungsseite liegt im Git-Verlauf. API lokal: `env DATEN=/tmp/wow-vote NAMEN=Heili,Zukk ERGEBNIS_OFFEN=1 ERGEBNIS_DETAILS=1 python3 vote-api/server.py`, Seite `site/vote/?api=http://localhost:8088`. Die Seite braucht den 3D-Spiegel unter `site/modelviewer/live/` samt `vote-wappen/` (lokal nur nach `node scripts/mirror-models.mjs`) |

## Prüfung

Entwurf, bitte bestätigen oder anpassen.

1. `npm run fetch` lokal ausführen und `index.html` öffnen. Nach dem Push: `gh run list -L 1` zeigt einen grünen Lauf.

## Deploy

GitHub Action `.github/workflows/update.yml` holt die Daten alle 5 Minuten und veröffentlicht auf GitHub Pages, aber nur bei einer Änderung der Seite (Fingerabdruck in `stand.json`, ohne `generatedAt`), spätestens nach 55 Minuten. Den Takt gibt der Pi vor (`wow-anstossen.timer` in `pi-homeserver`), der Zeitplan von GitHub ist nur die stündliche Reserve.

Nach 3 roten Läufen in Folge legt der Job `melden` ein Issue „Datenabruf rot“ an, der nächste grüne Lauf schließt es. Jeder Lauf holt den neuesten Stand von `main`, nicht den Commit beim Anstoß.

Abstimmung über den Wappenrock (beendet am 12.12.2026): `https://daniseehaus.github.io/wow-forever/vote/` zeigt nur noch einen Hinweis mit Link zum Ergebnis, die Show liegt unter `https://daniseehaus.github.io/wow-forever/reveal/`. Die 15 Designs stehen in `site/vote/designs.json`, die Vorschaubilder in `site/vote/wappen/`. Die eigenen Wappenröcke für den 3D-Viewer liegen in `vote-wappen/`, die Action kopiert sie nach `site/modelviewer/live/`. Die API `vote-api/` ist seit 14.12. abgeschaltet: Container `wow-vote` gestoppt, Funnel `ts-wow-vote` aus `pi-homeserver` entfernt, der Pi ist von außen nicht mehr erreichbar. Die Stimmen liegen weiter auf dem Pi in `~/wow-vote-daten/wappen.json` (die Farbabstimmung davor in `stimmen.json`). `~/pi-homeserver/scripts/deploy.sh wow-forever` startet den Container wieder, also nur für eine neue Abstimmung ausführen (dann auch den Funnel neu anlegen).

## Struktur

Siehe `README.md`.

## Projektregeln

Noch keine.

## Entscheidungen

Datum und Entscheidung, je eine Zeile. Neueste oben.

- 2026-12-17: Stabilität: Auf Handy und Tablet (grober Zeiger oder höchstens 4 GB Speicher) zeigt nur die gewählte Kachel eine 3D-Figur, ohne Wahl die erste, die übrigen ihr 2D-Bild. Fünf Figuren belegten im Handy-Format 1,7 GB, iOS beendete den Tab (Abstürze, Neuladen). Mit Sparmodus etwa 0,4 GB. `?sparsam` und `?voll` erzwingen den Modus. Jeder Abschnitt der Seite ist einzeln abgesichert, ein Fehler lässt die übrigen stehen. Die Action veröffentlicht nur bei Änderung, spätestens nach 55 Minuten: Vorher leerten 12 Veröffentlichungen pro Stunde den Cache von Pages, Modelldateien kamen teils mit Fehler 503. Der Teilen-Knopf auf einem Handy war eine alte Kopie der Seite, nicht der aktuelle Stand.
- 2026-12-17: Der Gildenwappenrock (Item 5976) zeigt im 3D den Wappenrock der Gilde, Design 15 (Charcoal Goldnaht, Anzeige 9950150 aus `vote-wappen/`, `config.json` unter `guild.tabardDisplay`). Wowhead hat für die Forever-Anzeige 736793 keine 3D-Datei, und das Wappen setzt nur das Spiel selbst zusammen. Vorher trugen die Figuren keinen Wappenrock. `scripts/mirror-models.mjs` nimmt Dateien aus `vote-wappen/` statt von Wowhead.
- 2026-12-17: Die Session zeigt keine Quests mehr: keine Kachel „Quests“, keine Quest-Spalte je Spieler. Die Zahl wirkte immer zu hoch. Der Abschnitt „Quests“ bleibt unverändert.
- 2026-12-14: Die Abstimmungs-API ist abgeschaltet, damit der Pi nicht mehr von außen erreichbar ist. Container `wow-vote` gestoppt, Funnel `ts-wow-vote` samt Konfiguration entfernt. Die Daten in `~/wow-vote-daten` bleiben. Die Show `/reveal/` braucht die API nicht.
- 2026-12-12: Die Show `/reveal/` ist vorübergehend gesperrt und zeigt nur „BRB“, weil sie auf Handys bei Platz 3 neu lud (Grafikspeicher voll, freigegebene 3D-Figuren hielten ihre WebGL-Kontexte). `site/model3d.js` gibt die Kontexte jetzt beim Entfernen sofort frei und leert die Felder des Viewers: Die Bibliothek hielt sonst etwa 300 MB je Figur fest (1,6 GB bei Platz 3, gemessen im Handy-Format). Nach dem Test auf einem echten Handy ist die Sperre am selben Tag wieder aufgehoben.
- 2026-12-12: Bekanntgabe: Die Show `/reveal/` geht mit dem Endergebnis live (alle 7 Stimmen, Pavels Nachtrag). Die Abstimmungsseite `/vote/` ist durch einen Hinweis mit Link zur Show ersetzt. Die API auf dem Pi läuft weiter, das Ergebnis der Show ändert sich dadurch aber nicht mehr.
- 2026-12-12: Pavel hat Design 15 (Charcoal Goldnaht) bei der Abstimmung ausgelassen und die Wertung 4 per Nachricht nachgereicht. Sie zählt im Ergebnis der Show (`site/reveal/ergebnis.json`). In `~/wow-vote-daten/wappen.json` auf dem Pi steht sie nicht, dort fehlt die Wertung weiter (Stand 12.12.).
- 2026-12-10: Das Ergebnis der Wappen-Abstimmung zeigt eine Modenschau unter `/reveal/`: Platz 7 bis 1 laufen über einen Laufsteg (7 Plätze, weil 7 Personen abstimmen), dazwischen der letzte Platz als Gag (Stempel „Abgelehnt“, Security-Satz, ein Stiefel tritt die Figur mit Geräusch seitlich aus dem Bild). Zum Schluss kommen alle sieben animiert zurück auf eine Treppe (links Platz 1 oben, rechts Platz 7). Auf dem Handy im Hochformat zeigt das Schlussbild statt der Treppe eine Rangliste: je Platz eine Zeile mit Figur und Balken (Länge nach Ø). Musik: ein eigenes Lied der Gilde (`site/reveal/song.mp3`, 160 kbit/s) im Hintergrund, startet mit „Show starten“. Ein Knopf oben rechts (oder die Leertaste) pausiert die Show samt Song und setzt sie fort. Die Show dauert bei normaler Geschwindigkeit etwa 1:55 bis zum Schlussbild. Das Startbild lädt alle Figuren vor, bevor „Show starten“ frei wird. Auf Handy und Tablet (grober Zeiger oder wenig Speicher) gilt ein Sparmodus: höchstens zwei 3D-Figuren gleichzeitig, das Schlussbild ist eine Rangliste mit Bildern der Wappenröcke statt Figuren (12.12., die Seite brach auf einem Handy beim Laden bei 5/8 ab). Platz 1 trägt immer ein Orc (bester Tanz im Finale). Die übrigen Plätze der Top verteilt das Skript so, dass jede Person einmal läuft und die niedrigste Wertung eines Models für sein Design möglichst hoch ist (danach die höchste Summe), den letzten Platz die Person, die ihn am höchsten gewertet hat, auch wenn sie schon auf der Treppe steht. Die Karten nennen Platz, Design, Ø, Zahl der Stimmen und das Model, ohne Hinweis „Größter Fan“ (12.12.). Die Show ist seit 12.12. live. Im Schlussbild öffnet der Link „Details“ eine sortierbare Tabelle aller Designs mit der Wertung jeder Person mit Namen, die Karten der Plätze zeigen keine Einzelwertungen. Damit ist die Abstimmung zur Bekanntgabe nicht mehr anonym, so gewünscht (11.12.). Ohne `ergebnis.json` zeigt die Seite nur einen Teaser, die Datei ist seit der Bekanntgabe (12.12.) im Repo.
- 2026-12-09: Zweite Runde der Wappen-Abstimmung unter `/vote/`: 15 feste Wappenröcke, je 5 für die drei besten Grundfarben (Deep ocean, Crimson, Charcoal). Fackel und Rand haben dieselbe Farbe, Randmuster nur Naht (Stitched) oder Runen (Runic). Jede Person wählt ihren Charakter, sieht jedes Design am eigenen 3D-Modell, wertet 1 bis 5 und kann je Design einen Kommentar schreiben (höchstens 280 Zeichen). Die Farbseite ist entfernt, ihre Stimmen bleiben unberührt in `stimmen.json`, die neue Runde nutzt `wappen.json`. Kommentare nennt das Ergebnis nur mit `ERGEBNIS_DETAILS=1`, ohne Namen.
- 2026-12-09: Das Ergebnis der Abstimmung bleibt bis zum Ende geheim. Die Seite zeigt den Knopf „Ergebnis“ nur mit `?ergebnis`, die API gibt das Ergebnis erst mit `ERGEBNIS_OFFEN: "1"` in `docker-compose.yml` frei. Zum Ansehen: `stimmen.json` vom Pi kopieren und lokal mit `ERGEBNIS_OFFEN=1` starten. `ERGEBNIS_DETAILS=1` zeigt dazu die Wertung jeder Person als Spalte P1, P2, … ohne Namen, sortiert nach Inhalt.
- 2026-12-08: Die Kachel „Quests“ der Session zählt jede Quest einmal, auch wenn mehrere Spieler sie abgeschlossen haben. Kachel und Zeilen je Spieler zählen nach Zone und Titel: Schritte einer Questreihe (Elixier der Pein 517 und 524) zählen als eine Quest. Session vom 7.12.: Kachel 16 statt 88, Wladimir 14 statt 20.
- 2026-12-07: Wappen der Gilde: Symbol ist die Fackel (Burning torch, Abstimmung der Gilde). Die Farbe wählt die Gilde unter `/vote/`: eine Wertung 1 bis 5 je Grundfarbe (51 Farben), Weiß und Schwarz als Symbolfarbe nur zur Ansicht. Abstimmen geht ohne Konto mit einem von sieben Namen (Bernhard, Dennis, Heili, Orkward, Pavel, Wladimir, Zukk, `NAMEN` in `docker-compose.yml`); die erste Stimme bindet den Namen an den Browser. Die Abstimmung ist anonym: Der Server speichert nur einen Hash des Namens, das Ergebnis nennt nur die Zahl der Stimmen. Die Stimmen liegen auf dem Pi, öffentlich nur diese API (Tailscale Funnel), weil GitHub Pages nichts speichern kann und claude.ai-Seiten von außen nur lesbar sind.
- 2026-11-27: Crafting zeigt nur Items, deren Mindestlevel der Charakter schon hat. Die blassen „bald“-Zeilen (bis 3 Level darüber) entfallen.
- 2026-11-27: Crafting schlägt Rüstung nur in der höchsten Rüstungsart der Klasse vor (Krieger und Paladin Kette, ab 40 Platte; Jäger und Schamane Leder, ab 40 Kette; Schurke und Druide Leder; Stoffträger Stoff). Umhänge, Ringe, Hals, Schmuck und Nebenhand zählen für alle. Daten von sixtyupgrades.com übernehmen wir nicht: Die Nutzungsbedingungen verbieten Kopie und öffentliche Anzeige, die Daten kommen aus einer nicht öffentlichen API.
- 2026-11-26: Forever liefert seit dem 25.11. kein Itemlevel mehr an der Ausrüstung. Es kommt aus den Spieldaten von Blizzard, sonst aus dem Tooltip von Wowhead für Forever (Classic-Daten weichen ab), gemerkt in `data/item-levels.json`. Das angelegte Itemlevel rechnet der Abruf selbst: 16 Plätze ohne Hemd, Wappenrock, Munition und Fernkampf, Zweihand doppelt, abgerundet.
- 2026-11-26: Account-Erfolge zählen nur, wenn Klasse oder Beruf zum Charakter passen. Andere Account-Erfolge (zum Beispiel Dungeonerforscher) fallen weg. Schon getragene Items kommen nicht erneut in den Feed, eine Angel zählt nie als altes Item eines Upgrades. Feed und Gilden-Feed sind entsprechend bereinigt.
- 2026-11-26: Zwei Sessions am selben Abend: Die zweite zählt ab dem Ende der ersten (20.11., 20:14 korrigiert auf +0 Level). Fällt ein Teil des Abrufs aus (Talente, Quests, Werte, Bilder), gilt der alte Stand.
- 2026-11-26: Crafting rechnet die Verzauberung des alten Items mit. Tanks zählen Rüstung und Verteidigung stärker, Krit und Treffer zählen als Wertung (etwa 0,7 je Punkt), Verstärker und Vergelter zählen etwas Intelligenz. Der Kopf zählt nur Item-Upgrades, Rüstungssets haben keinen Rang.
- 2026-11-26: Gildentabelle: Jeder Hauptberuf hat eine feste Spalte, Sammelberufe links (dazu Verzauberkunst, damit kein Mitglied zwei Berufe in einer Spalte hat). Die Seite wählt die Aufteilung aus den Daten. Fällt der Abruf der Berufe aus, gelten die alten Berufe (Pawris stand am 24.11. fälschlich mit „lernt Kürschnerei“ im Feed). Pawris ist zu Recht inaktiv, die API nennt als letzten Login den 08.11.
- 2026-11-14: Loadout und Gilden-Detail zeigen den Levelfortschritt (XP im Level aus dem Profil). Forever nutzt die Classic-Kurve, alle XP-Werte lagen darunter.
- 2026-11-14: Die Gilde kommt aus der Mitgliederliste der API (Roster, in Forever neu), `config.json` nennt nur den Namen. Fällt die Liste aus, gilt die letzte `guild.json`. Jäger zeigen ihre Begleiter im Loadout und im Gilden-Detail.
- 2026-11-14: Prep zeigt „Lehrer“ nur, bis sich der Spieler nach der Session neu eingeloggt hat. Die API kennt keine gelernten Zauber, ein erneuter Login gilt als Besuch beim Lehrer.
- 2026-11-14: Session-Werte je Spieler gelten ab seinem letzten Logout mehr als 3 Stunden vor der Session. Solo-Spiel dazwischen zählt nicht mit (auch nicht Items und Quests). Wer bis 3 Stunden nach dem Ende ausloggt (Absturz), gehört noch zur Session. Orkward von Hand nachgetragen: Session 3 Level 11 → 14 (Absturz, Logout 08:37), Session 4 Level 15 → 18.

- 2026-11-14: Die Seite lädt neu, wenn man nach mehr als 15 Minuten zu ihr zurückkehrt. Vom Home-Bildschirm blieb sonst ein alter Stand stehen (Teilen-Knopf noch Tage nach dem Entfernen). Auf dem Handy stehen die Prep-Karten untereinander (zwei Spalten wirkten versetzt), Quest-Namen rutschen unter den Titel, wenn der Platz nicht reicht.
- 2026-11-11: Listen laufen spaltenweise (erst links runter, dann rechts) und zeigen links ihren Sortierwert: Aktivität die Uhrzeit, Crafting den Rang (1 = größtes Upgrade), Quests die Anzahl je Zone, Leveling die Levelspanne. Eine einzelne Quest-Karte mit bis zu 4 Quests ist so breit wie eine Karte unter mehreren. Crafting zeigt altes Item → neues Item, der Tooltip nur die beiden Items ohne Material.
- 2026-11-11: Crafting sortiert nach dem größten Upgrade und hat einen Spielerfilter („bekommt“ oder „stellt her“). Ohne Filter stehen nur die 8 größten Upgrades da, der Rest auf Klick. Fernkampfwaffen zählen nur für Jäger voll, für Stoffträger der Zauberstab, für Nahkämpfer kaum.
- 2026-11-10: Leveling: Die Zone mit den meisten offenen Quests der Gruppe gilt als aktuelle Zone und bleibt der Tipp, solange das Level passt. Zonen, die nicht über ihre Stufe hinausgehen (Silberwald neben Brachland), fallen als Tipp weg.
- 2026-11-10: Session ohne „Teilen“ und ohne Streifen oben (auch Loadout). Datum und Schluss stehen im Kopf des Abschnitts. Die Kopfleiste zeigt keinen Untertitel und keinen Sync mehr, der Stand steht in der Fußzeile.
- 2026-11-09: Die Aktivität der Gilde zeigt dasselbe wie der Squad (jedes Level-Up, Items ab Rar, Berufe, Erfolge), dazu Beitritt und Austritt. Die Gilde ist klein. Die Kennzahl „Aktiv in 7 Tagen“ entfällt.
- 2026-11-09: Das Loadout startet eingeklappt und öffnet erst mit einem Klick auf eine Kachel. Die Seite merkt sich keine Auswahl mehr.
- 2026-11-09: Squad-Charaktere gehören erst zur Gilde, wenn ihr Profil die Gilde nennt (Orkward ist noch nicht beigetreten). Aktivität zeigt mindestens 3 Tage. Crafting zeigt vorerst keine Verzauberungen.
- 2026-11-09: Gilde gegründet am 08.11.2026 um 21:59, alle damaligen Mitglieder mit Beitritt um 22:00. Ereignisse davor stehen nicht im Feed. Die Gildenseite zeigt keine Ränge. Berufe in der Tabelle als zwei Spalten mit Balken. Volk „Himmelsgeborener der Windformer“ heißt kurz „Himmelsgeborener“.
- 2026-11-09: Abschnitt Squad (Buffs und Tools) entfällt. 3D läuft auch auf Handys. Ohne 3D zeigt die Bühne den 2D-Render, bei fehlendem Blizzard-Render einen Schnappschuss des 3D-Modells, nicht das Klassen-Icon.
- 2026-11-09: Forever-API: Das Charakterprofil nennt jetzt die Gilde (`guild`), eine Mitgliederliste (Roster) gibt es weiter nicht (404). Mitglieder bleiben in `config.json` unter `guild`.
- 2026-11-09: Der Pi stößt den Abruf alle 5 statt 15 Minuten an.
- 2026-11-09: „Verpasst“ zeigt eine Quest nur, wenn mindestens 2 andere Squad-Charaktere sie abgeschlossen haben. Keine Klassenquests (höchstens 3 Klassen erlaubt). Quests 5 oder mehr Level unter dem eigenen Level fallen weg. Die API kennt kein Quest-Level, als Ersatz gilt das niedrigste Level der Abschließenden beim Abschluss.
- 2026-11-08: Neue Baseline für Sessions: 2 gemeinsame Sessions (die letzte und heute, Level 1 bis 10). Die automatische Erkennung beginnt danach (`sessionBaseline` in `config.json`).
- 2026-11-08: Squad bekommt Crafting (nur gelernte Rezepte, Wertevergleich nach Spielweise statt Itemlevel, auch Verzauberungen und Rüstungssets, keine Verbrauchsgüter, Liste „Hersteller → Empfänger“) und Quests (nur „Verpasst seit dem Logout“, den Rest stimmt der Squad live ab). Keine Beute-Wunschliste, die API kennt keine Forever-Dungeonbeute. Erfolge stehen ohne Punkte in der Aktivität. Bühne der Modelle ohne Runenkreis, nur Schein und Glühwürmchen.
- 2026-11-08: Beide Seiten haben dieselbe Navigation (Abschnitte der Startseite, „Guild“ am Ende). Talentbäume bis 760 px zum Wischen, kein Karussell, darüber unverändert. Eine Namenskorrektur in `config.json` erzeugt im Gilden-Feed kein Ereignis.
- 2026-11-08: Die ganze Seite folgt Forever: Talentbäume aus der Battle.net API (`talent-tree`), Wowhead-Links und Tooltips unter `/forever/`, Zonen, Dungeons, Raids, Buffs und Klassenaufgaben in `meta.js` auf Stand 1.60.1.
- 2026-11-08: Gildenseite als eigene Seite `gilde.html`: ganze Gilde, sortierbare Tabelle ohne Talente-Spalte, Kennzahlen, Filter nur Klasse und Suche (Berufe über die Sortierung), Detail mit 3D für alle Mitglieder und kompletten Talentbäumen, Gilden-Feed (Beitritt, Austritt, Rang, Level-Meilensteine, epische Items). Inaktiv ab 14 Tagen, blass am Ende. Kein Standort, nur „zuletzt online“. Keine Twink-Zuordnung, kein Berufe-Verzeichnis, keine Diagramme, kein Dungeon-Finder, keine Ranglisten.
- 2026-11-08: 3D für Forever über den Live-Viewer (`forever.modelEnv: "live"`). Der Classic-Viewer lädt `.mo3`-Dateien, die Wowhead nicht mehr liefert.
- 2026-11-08: Forever-API kennt keine Gilden (kein Gildenfeld, kein Roster). Mitglieder und Ränge stehen in `config.json` unter `guild`.
