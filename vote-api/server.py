"""Abstimmung über den Wappenrock der Gilde Geilbleiber: feste Designs (DESIGNS, Standard 15), je eine Wertung 1 bis 5
und ein freiwilliger Kommentar.

Kleine API ohne Abhängigkeiten. Die Seite liegt auf GitHub Pages (site/vote/), die Stimmen hier auf dem Pi.
Öffentlich erreichbar über Tailscale Funnel: https://wow-vote.armadillo-adhara.ts.net

Jede Person stimmt unter ihrem Charakternamen ab (nur Namen aus NAMEN). Die erste Stimme bindet den Namen an ein Token,
das nur der Browser der Person kennt. Ändern darf die Stimme nur, wer das Token hat.
Anonym: Gespeichert wird nur ein Hash des Namens, das Ergebnis nennt nur die Zahl der Abstimmenden.
Das Ergebnis ist gesperrt, bis ERGEBNIS_OFFEN=1 gesetzt ist. Bis dahin sieht es niemand über die API.
Mit ERGEBNIS_DETAILS=1 nennt das Ergebnis zusätzlich die Wertungen jeder Person und die Kommentare je Design, ohne Namen
und sortiert nach Inhalt (nicht nach Zeit), damit die Reihenfolge niemanden verrät. Gedacht für die lokale Auswertung.
Die Stimmen liegen in DATEN/STIMMEN (Standard wappen.json). Die Farbabstimmung davor liegt unberührt in stimmen.json.

Endpunkte:
  GET  /                    Lebenszeichen für deploy.sh
  GET  /api/ergebnis        Summe und Anzahl je Design, Zahl der Abstimmenden (403, solange gesperrt)
  GET  /api/stimme?name=&token=   eigene Stimme mit Kommentaren (nur mit passendem Token)
  POST /api/stimme          {"name", "token", "f", "k"}: f sind DESIGNS Ziffern 0 bis 5, 0 = keine Wertung;
                            k ist eine Liste mit DESIGNS Kommentaren (je höchstens 280 Zeichen). Fehlt k, bleiben die alten.
"""

import hashlib
import json
import os
import re
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

PORT = int(os.environ.get("PORT", "8088"))
DATEI = os.path.join(os.environ.get("DATEN", "/daten"), os.environ.get("STIMMEN", "wappen.json"))
URSPRUENGE = {u.strip() for u in os.environ.get("URSPRUENGE", "https://daniseehaus.github.io").split(",") if u.strip()}
NAMEN = {n.strip().lower() for n in os.environ.get("NAMEN", "").split(",") if n.strip()}  # leer: alle Namen erlaubt
ANZAHL = int(os.environ.get("DESIGNS", "15"))
MAX_KOMMENTAR = 280
MAX_PERSONEN = 300
MAX_BODY = 64 * 1024
POSTS_JE_MINUTE = 40

NAME_RE = re.compile(r"^[^\W\d_](?:[^\W\d_]|[ '\-]){1,31}$")
WERTE_RE = re.compile(r"^[0-5]{%d}$" % ANZAHL)

sperre = threading.Lock()
anfragen: dict[str, list[float]] = {}


def ergebnis_offen() -> bool:
    return os.environ.get("ERGEBNIS_OFFEN", "0") == "1"


def details_an() -> bool:
    return os.environ.get("ERGEBNIS_DETAILS", "0") == "1"


def laden() -> dict:
    try:
        with open(DATEI, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return {}


def speichern(daten: dict) -> None:
    tmp = DATEI + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(daten, f, ensure_ascii=False, indent=1)
    os.replace(tmp, DATEI)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def schluessel(name: str) -> str:
    return hashlib.sha256(("wow-vote:" + name.lower()).encode()).hexdigest()


def ergebnis(daten: dict) -> dict:
    summe, anzahl = [0] * ANZAHL, [0] * ANZAHL
    personen = 0
    einzeln = []
    kommentare = [[] for _ in range(ANZAHL)]
    for eintrag in daten.values():
        werte = eintrag.get("f", "")
        if not WERTE_RE.match(werte) or werte.strip("0") == "":
            continue
        personen += 1
        einzeln.append(werte)
        for i, k in enumerate(eintrag.get("k") or []):
            if i < ANZAHL and k:
                kommentare[i].append(k)
        for i, z in enumerate(werte):
            if z != "0":
                summe[i] += int(z)
                anzahl[i] += 1
    aus = {"personen": personen, "summe": summe, "anzahl": anzahl}
    if details_an():
        aus["einzeln"] = sorted(einzeln, reverse=True)
        aus["kommentare"] = [sorted(k) for k in kommentare]
    return aus


def zu_viele(ip: str) -> bool:
    jetzt = time.time()
    liste = [t for t in anfragen.get(ip, []) if jetzt - t < 60]
    liste.append(jetzt)
    anfragen[ip] = liste
    if len(anfragen) > 5000:
        anfragen.clear()
    return len(liste) > POSTS_JE_MINUTE


class Handler(BaseHTTPRequestHandler):
    server_version = "wow-vote"

    def log_message(self, fmt, *args):  # knapp, ohne IP
        print(f"{self.command} {urlparse(self.path).path} {args[1] if len(args) > 1 else ''}", flush=True)

    def cors(self) -> None:
        herkunft = self.headers.get("Origin", "")
        if herkunft in URSPRUENGE or re.match(r"^http://(localhost|127\.0\.0\.1):\d+$", herkunft):
            self.send_header("Access-Control-Allow-Origin", herkunft)
            self.send_header("Vary", "Origin")

    def antwort(self, status: int, inhalt: dict | str) -> None:
        roh = (inhalt if isinstance(inhalt, str) else json.dumps(inhalt, ensure_ascii=False)).encode()
        self.send_response(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8" if isinstance(inhalt, str) else "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(roh)))
        self.cors()
        self.end_headers()
        self.wfile.write(roh)

    def do_OPTIONS(self):
        self.send_response(204)
        self.cors()
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Max-Age", "86400")
        self.end_headers()

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/":
            return self.antwort(200, "wow-vote läuft")
        if url.path == "/api/ergebnis":
            if not ergebnis_offen():
                return self.antwort(403, {"fehler": "Ergebnis noch nicht offen"})
            with sperre:
                return self.antwort(200, ergebnis(laden()))
        if url.path == "/api/stimme":
            q = parse_qs(url.query)
            name, token = (q.get("name") or [""])[0].strip(), (q.get("token") or [""])[0]
            with sperre:
                eintrag = laden().get(schluessel(name))
            if not eintrag or not token or eintrag["token"] != hash_token(token):
                return self.antwort(404, {"fehler": "unbekannt"})
            return self.antwort(200, {"f": eintrag["f"], "k": eintrag.get("k") or [""] * ANZAHL})
        self.antwort(404, {"fehler": "unbekannt"})

    def do_POST(self):
        if urlparse(self.path).path != "/api/stimme":
            return self.antwort(404, {"fehler": "unbekannt"})
        ip = (self.headers.get("X-Forwarded-For") or self.client_address[0]).split(",")[0].strip()
        if zu_viele(ip):
            return self.antwort(429, {"fehler": "zu viele Anfragen"})
        laenge = int(self.headers.get("Content-Length") or 0)
        if laenge <= 0 or laenge > MAX_BODY:
            return self.antwort(413, {"fehler": "ungültig"})
        try:
            body = json.loads(self.rfile.read(laenge))
            name = str(body.get("name", "")).strip()
            token = str(body.get("token") or "")
            werte = str(body.get("f", ""))
            kommentare = body.get("k")
            if kommentare is not None:
                if not isinstance(kommentare, list) or len(kommentare) != ANZAHL:
                    raise ValueError
                kommentare = [str(k or "").strip()[:MAX_KOMMENTAR] for k in kommentare]
        except (ValueError, AttributeError):
            return self.antwort(400, {"fehler": "ungültig"})
        if not NAME_RE.match(name) or not WERTE_RE.match(werte) or len(token) > 100:
            return self.antwort(400, {"fehler": "ungültig"})
        if NAMEN and name.lower() not in NAMEN:
            return self.antwort(403, {"fehler": "Name nicht auf der Liste"})

        with sperre:
            daten = laden()
            key = schluessel(name)
            eintrag = daten.get(key)
            if eintrag is None:
                if len(daten) >= MAX_PERSONEN:
                    return self.antwort(507, {"fehler": "voll"})
                token = secrets.token_urlsafe(24)
                eintrag = {"token": hash_token(token)}
            elif not token or eintrag["token"] != hash_token(token):
                return self.antwort(403, {"fehler": "Name vergeben"})
            eintrag["f"] = werte
            if kommentare is not None:
                eintrag["k"] = kommentare
            eintrag["t"] = int(time.time())
            daten[key] = eintrag
            speichern(daten)
            antwort = {"token": token}
            if ergebnis_offen():
                antwort["ergebnis"] = ergebnis(daten)
            return self.antwort(200, antwort)


if __name__ == "__main__":
    os.makedirs(os.path.dirname(DATEI), exist_ok=True)
    print(f"wow-vote auf Port {PORT}, Daten in {DATEI}", flush=True)
    ThreadingHTTPServer(("0.0.0.0", PORT), Handler).serve_forever()
