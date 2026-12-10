"""Ergebnisdaten für die Show unter site/reveal/ aus den Stimmen der Wappen-Abstimmung.

Aufruf: python3 scripts/reveal-daten.py <wappen.json> [--top 6]
Schreibt site/reveal/ergebnis.json. Die Datei ist nicht versioniert: Sie geht erst zur Bekanntgabe live
(dann committen mit git add -f site/reveal/ergebnis.json).

Rangfolge: Schnitt absteigend, bei Gleichstand mehr Stimmen, dann kleinere Design-Nummer.
Models: Jeder Platz bekommt die Person, die das Design am höchsten gewertet hat, verteilt von Platz 1 abwärts;
jede Person läuft einmal. Ist niemand mehr frei, laufen Personen ohne Stimme. Den letzten Platz (Gag) trägt,
wer übrig bleibt. Die Datei enthält keine Einzelwertungen, nur das Model und ob es die höchste Wertung gab.
"""
import hashlib
import json
import os
import re
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
NAMEN = ["Bernhard", "Dennis", "Heili", "Orkward", "Pavel", "Wladimir", "Zukk"]


def designs():
    seite = open(os.path.join(ROOT, "site/vote/index.html"), encoding="utf-8").read()
    return json.loads("[" + re.search(r"const DESIGNS=\[(.*?)\n\];", seite, re.S).group(1) + "]")


def auswerten(stimmen: dict, liste: list, top: int) -> dict:
    n = len(liste)
    zu_name = {hashlib.sha256(("wow-vote:" + x.lower()).encode()).hexdigest(): x for x in NAMEN}
    wertung = {}  # Name -> Liste der Wertungen
    for key, e in stimmen.items():
        f = e.get("f", "")
        if key in zu_name and len(f) == n and f.strip("0"):
            wertung[zu_name[key]] = [int(c) for c in f]

    zeilen = []
    for i, d in enumerate(liste):
        werte = [w[i] for w in wertung.values() if w[i]]
        zeilen.append({"i": i, "schnitt": sum(werte) / len(werte) if werte else 0, "stimmen": len(werte)})
    rang = sorted(zeilen, key=lambda z: (-z["schnitt"], -z["stimmen"], z["i"]))

    frei = list(NAMEN)

    def model(i):
        kandidaten = sorted((n_ for n_ in frei if n_ in wertung and wertung[n_][i]), key=lambda n_: (-wertung[n_][i], NAMEN.index(n_)))
        if kandidaten:
            beste = wertung[kandidaten[0]][i]
            wahl = kandidaten[0]
            fan = beste == max(w[i] for w in wertung.values())
        else:
            ohne = [n_ for n_ in frei if n_ not in wertung] or frei
            wahl, fan = ohne[0], False
        frei.remove(wahl)
        return wahl, fan

    def eintrag(z, platz):
        d = liste[z["i"]]
        grund, muster = d["name"].split(" · ")
        return {"platz": platz, "nummer": z["i"] + 1, "grund": grund, "muster": muster, "display": d["display"],
                "thumb": "../vote/" + d["thumb"], "schnitt": round(z["schnitt"], 2), "stimmen": z["stimmen"]}

    plaetze = []
    for platz, z in enumerate(rang[:top], 1):
        e = eintrag(z, platz)
        e["model"], e["fan"] = model(z["i"])
        plaetze.append(e)
    flop = eintrag(rang[-1], len(rang))
    flop["model"] = frei[0] if frei else plaetze[-1]["model"]
    return {"stand": time.strftime("%Y-%m-%dT%H:%M"), "personen": len(wertung), "designs": n, "plaetze": plaetze, "flop": flop}


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    top = int(sys.argv[sys.argv.index("--top") + 1]) if "--top" in sys.argv else 6
    daten = auswerten(json.load(open(sys.argv[1], encoding="utf-8")), designs(), top)
    ziel = os.path.join(ROOT, "site/reveal/ergebnis.json")
    os.makedirs(os.path.dirname(ziel), exist_ok=True)
    json.dump(daten, open(ziel, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    for p in daten["plaetze"]:
        print(f'{p["platz"]}. {p["grund"]} · {p["muster"]} {p["schnitt"]:.2f} ({p["stimmen"]}) Model {p["model"]}{" (höchste Wertung)" if p["fan"] else ""}')
    f = daten["flop"]
    print(f'Letzter: {f["grund"]} · {f["muster"]} {f["schnitt"]:.2f} Model {f["model"]}')
