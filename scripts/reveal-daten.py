"""Ergebnisdaten für die Show unter site/reveal/ aus den Stimmen der Wappen-Abstimmung.

Aufruf: python3 scripts/reveal-daten.py <wappen.json> [--top 7] [--nachtrag Name:Design=Wertung ...]
--nachtrag ergänzt eine Wertung, die nicht über die Seite kam (zum Beispiel per Nachricht), Design als Nummer 1 bis 15.
Schreibt site/reveal/ergebnis.json. Die Datei ist nicht versioniert: Sie geht erst zur Bekanntgabe live
(dann committen mit git add -f site/reveal/ergebnis.json).

Rangfolge: Schnitt absteigend, bei Gleichstand mehr Stimmen, dann kleinere Design-Nummer.
Models: Jede Person trägt höchstens einen Platz der Top, Platz 1 trägt immer ein Orc (bester Tanz im Finale).
Unter allen erlaubten Verteilungen gilt die, bei der die niedrigste Wertung eines Models für sein Design am höchsten ist,
danach die mit der höchsten Summe der Wertungen, danach die, die den vorderen Plätzen höhere Wertungen gibt.
So trägt jedes Design der Top möglichst jemand, der es hoch gewertet hat. Personen ohne Stimme zählen mit Wertung 0.
Den letzten Platz (Gag) trägt die Person, die ihn am höchsten gewertet hat (größter Fan),
auch wenn sie schon einen Platz der Top trägt.
Unter "alle" stehen alle Designs in Rangfolge mit der Wertung jeder Person mit Namen
(Details im Schlussbild), "namen" nennt die Personen mit Stimme.
"""
import hashlib
import itertools
import json
import os
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMEN = ["Bernhard", "Dennis", "Heili", "Orkward", "Pavel", "Wladimir", "Zukk"]
# Platz 1 trägt immer ein Orc (bester Tanz im Finale): der Orc mit der höchsten Wertung für den Sieger
ORCS = ["Wladimir", "Bernhard", "Orkward"]


def designs():
    # Die 15 Designs der Abstimmung (Name, Anzeige-ID, Vorschaubild); die Abstimmungsseite ist beendet
    return json.load(open(os.path.join(ROOT, "site/vote/designs.json"), encoding="utf-8"))


def auswerten(stimmen: dict, liste: list, top: int) -> dict:
    n = len(liste)
    zu_name = {hashlib.sha256(("wow-vote:" + x.lower()).encode()).hexdigest(): x for x in NAMEN}
    wertung = {}  # Name -> Liste der Wertungen
    for key, e in stimmen.items():
        f = e.get("f", "")
        if key in zu_name and len(f) == n and f.strip("0"):
            wertung[zu_name[key]] = [int(c) for c in f]

    if not wertung:
        sys.exit("Keine gültigen Stimmen: wappen.json enthält keine Wertung einer bekannten Person.")
    if top > len(NAMEN):
        print(f"Hinweis: --top {top} ist größer als die Zahl der Personen, nutze {len(NAMEN)} (jede Person trägt einen Platz).")
        top = len(NAMEN)

    zeilen = []
    for i, d in enumerate(liste):
        werte = [w[i] for w in wertung.values() if w[i]]
        zeilen.append({"i": i, "schnitt": sum(werte) / len(werte) if werte else 0, "stimmen": len(werte)})
    rang = sorted(zeilen, key=lambda z: (-z["schnitt"], -z["stimmen"], z["i"]))

    def wert(n_, i):
        return wertung[n_][i] if n_ in wertung else 0

    def verteilen(top_zeilen):
        """Beste Verteilung der Personen auf die Plätze der Top (siehe oben), Platz 1 nur für Orcs."""
        beste, bester_rang = None, None
        for folge in itertools.permutations(NAMEN, len(top_zeilen)):
            if folge[0] not in ORCS:
                continue
            werte = [wert(n_, z["i"]) for n_, z in zip(folge, top_zeilen)]
            rang = (min(werte), sum(werte), werte)
            if bester_rang is None or rang > bester_rang:
                beste, bester_rang = folge, rang
        return beste

    def eintrag(z, platz):
        d = liste[z["i"]]
        grund, muster = d["name"].split(" · ")
        return {"platz": platz, "nummer": z["i"] + 1, "grund": grund, "muster": muster, "display": d["display"],
                "thumb": "../vote/" + d["thumb"], "schnitt": round(z["schnitt"], 2), "stimmen": z["stimmen"],
                "wertungen": {n_: w[z["i"]] for n_, w in wertung.items() if w[z["i"]]}}

    plaetze = []
    for platz, (z, n_) in enumerate(zip(rang[:top], verteilen(rang[:top])), 1):
        e = eintrag(z, platz)
        e["model"] = n_
        e["fan"] = n_ in wertung and wertung[n_][z["i"]] == max(w[z["i"]] for w in wertung.values())
        plaetze.append(e)
    for e in plaetze:
        del e["wertungen"]
    alle = [eintrag(z, platz) for platz, z in enumerate(rang, 1)]
    flop = eintrag(rang[-1], len(rang))
    del flop["wertungen"]
    # Den letzten Platz trägt, wer ihn am höchsten gewertet hat (größter Fan), auch wenn die Person schon auf der Treppe steht
    i = rang[-1]["i"]
    fans = sorted((n_ for n_ in wertung if wertung[n_][i]), key=lambda n_: (-wertung[n_][i], NAMEN.index(n_)))
    frei = [n_ for n_ in NAMEN if n_ not in {e["model"] for e in plaetze}]
    flop["model"] = fans[0] if fans else (frei[0] if frei else plaetze[-1]["model"])
    flop["fan"] = bool(fans)
    return {"stand": time.strftime("%Y-%m-%dT%H:%M"), "personen": len(wertung), "designs": n, "plaetze": plaetze, "flop": flop,
            "namen": [n_ for n_ in NAMEN if n_ in wertung], "alle": alle}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    top = int(sys.argv[sys.argv.index("--top") + 1]) if "--top" in sys.argv else 7
    stimmen = json.load(open(sys.argv[1], encoding="utf-8"))
    n_designs = len(designs())
    for i, arg in enumerate(sys.argv):
        if arg != "--nachtrag":
            continue
        for eintrag_ in sys.argv[i + 1:]:
            if eintrag_.startswith("--"):
                break
            name, rest = eintrag_.split(":")
            nr, w = (int(x) for x in rest.split("="))
            key = hashlib.sha256(("wow-vote:" + name.lower()).encode()).hexdigest()
            f = stimmen.setdefault(key, {"f": "0" * n_designs})["f"]
            stimmen[key]["f"] = f[:nr - 1] + str(w) + f[nr:]
            print(f"Nachtrag: {name} wertet Design {nr} mit {w}")
    daten = auswerten(stimmen, designs(), top)
    ziel = os.path.join(ROOT, "site/reveal/ergebnis.json")
    os.makedirs(os.path.dirname(ziel), exist_ok=True)
    json.dump(daten, open(ziel, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for p in daten["plaetze"]:
        print(f'{p["platz"]}. {p["grund"]} · {p["muster"]} {p["schnitt"]:.2f} ({p["stimmen"]}) Model {p["model"]}{" (höchste Wertung)" if p["fan"] else ""}')
    f = daten["flop"]
    print(f'Letzter: {f["grund"]} · {f["muster"]} {f["schnitt"]:.2f} Model {f["model"]}{" (höchste Wertung)" if f.get("fan") else ""}')
