"""Tests der Abstimmungs-API: python3 -m unittest discover vote-api"""
import json, os, sys, tempfile, threading, unittest, urllib.request, urllib.error

sys.path.insert(0, os.path.dirname(__file__))
TMP = tempfile.mkdtemp()
os.environ["DATEN"] = TMP
os.environ["NAMEN"] = "Wladimir,Zukk,Heili,Pavel,Orkward,Bernhard,Dennis"
os.environ["ERGEBNIS_OFFEN"] = "1"
os.environ["DESIGNS"] = "15"
import server  # noqa: E402

N = server.ANZAHL


def anfrage(port, pfad, daten=None, origin=None):
    req = urllib.request.Request(f"http://127.0.0.1:{port}{pfad}", data=None if daten is None else json.dumps(daten).encode(),
                                 headers={"Content-Type": "application/json", **({"Origin": origin} if origin else {})})
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, json.loads(r.read() or b"{}"), r.headers
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read() or b"{}"), e.headers


class Api(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        cls.port = cls.srv.server_address[1]
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()

    def setUp(self):
        if os.path.exists(server.DATEI):
            os.remove(server.DATEI)

    def stimme(self, name, f, token="", k=None):
        daten = {"name": name, "token": token, "f": f}
        if k is not None:
            daten["k"] = k
        return anfrage(self.port, "/api/stimme", daten)

    def test_erste_stimme_gibt_token_und_zaehlt(self):
        s, b, _ = self.stimme("Wladimir", "4" + "0" * (N - 1))
        self.assertEqual(s, 200)
        self.assertTrue(b["token"])
        self.assertEqual(b["ergebnis"]["summe"][0], 4)
        self.assertEqual(b["ergebnis"]["anzahl"][0], 1)
        self.assertEqual(b["ergebnis"]["personen"], 1)

    def test_aendern_nur_mit_token(self):
        _, b, _ = self.stimme("Zukk", "5" * N)
        s, _, _ = self.stimme("zukk", "1" * N)              # fremd, ohne Token
        self.assertEqual(s, 403)
        s, _, _ = self.stimme("Zukk", "1" * N, "falsch")
        self.assertEqual(s, 403)
        s, b2, _ = self.stimme("Zukk", "2" * N, b["token"])
        self.assertEqual(s, 200)
        self.assertEqual(b2["ergebnis"]["summe"][10], 2)
        self.assertEqual(b2["ergebnis"]["anzahl"][10], 1)

    def test_durchschnitt_mehrerer(self):
        self.stimme("Heili", "5" + "0" * (N - 1))
        self.stimme("Pavel", "1" + "3" * (N - 1))
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertEqual((e["summe"][0], e["anzahl"][0]), (6, 2))
        self.assertEqual((e["summe"][1], e["anzahl"][1]), (3, 1))
        self.assertEqual(e["personen"], 2)

    def test_eigene_stimme_lesen(self):
        _, b, _ = self.stimme("Orkward", "3" * N)
        s, own, _ = anfrage(self.port, f"/api/stimme?name=Orkward&token={b['token']}")
        self.assertEqual((s, own["f"]), (200, "3" * N))
        s, _, _ = anfrage(self.port, "/api/stimme?name=Orkward&token=x")
        self.assertEqual(s, 404)

    def test_ungueltige_eingaben(self):
        for name, f in [("", "1" * N), ("<b>", "1" * N), ("Wladimir", "6" * N), ("Wladimir", "1" * (N - 1)), ("1abc", "1" * N)]:
            s, _, _ = self.stimme(name, f)
            self.assertEqual(s, 400, (name, f))

    def test_leere_stimme_zaehlt_nicht(self):
        self.stimme("Dennis", "0" * N)
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertEqual(e["personen"], 0)

    def test_nur_namen_der_liste(self):
        s, _, _ = self.stimme("Pawris", "3" * N)
        self.assertEqual(s, 403)

    def test_anonym_gespeichert(self):
        self.stimme("Bernhard", "4" * N)
        roh = open(server.DATEI, encoding="utf-8").read().lower()
        self.assertNotIn("bernhard", roh)
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertNotIn("bernhard", json.dumps(e).lower())

    def test_cors_nur_fuer_pages(self):
        _, _, h = anfrage(self.port, "/api/ergebnis", origin="https://daniseehaus.github.io")
        self.assertEqual(h["Access-Control-Allow-Origin"], "https://daniseehaus.github.io")
        _, _, h = anfrage(self.port, "/api/ergebnis", origin="https://boese.example")
        self.assertIsNone(h["Access-Control-Allow-Origin"])

    def test_ergebnis_gesperrt(self):
        os.environ["ERGEBNIS_OFFEN"] = "0"
        try:
            s, b, _ = self.stimme("Heili", "4" * N)
            self.assertEqual(s, 200)
            self.assertNotIn("ergebnis", b)
            s, e, _ = anfrage(self.port, "/api/ergebnis")
            self.assertEqual(s, 403)
            self.assertNotIn("summe", e)
        finally:
            os.environ["ERGEBNIS_OFFEN"] = "1"

    def test_details_nur_mit_schalter(self):
        self.stimme("Zukk", "1" * N)
        self.stimme("Pavel", "5" * N)
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertNotIn("einzeln", e)
        os.environ["ERGEBNIS_DETAILS"] = "1"
        try:
            _, e, _ = anfrage(self.port, "/api/ergebnis")
            self.assertEqual(e["einzeln"], ["5" * N, "1" * N])
            self.assertNotIn("zukk", json.dumps(e).lower())
        finally:
            os.environ["ERGEBNIS_DETAILS"] = "0"

    def test_eigene_datei_fuer_wappen(self):
        self.assertEqual(os.path.basename(server.DATEI), "wappen.json")
        self.assertEqual(N, 15)

    def test_kommentare_speichern_und_lesen(self):
        k = [""] * N
        k[2] = "  Runen gefallen mir  "
        _, b, _ = self.stimme("Heili", "3" * N, k=k)
        _, own, _ = anfrage(self.port, f"/api/stimme?name=Heili&token={b['token']}")
        self.assertEqual(own["k"][2], "Runen gefallen mir")
        self.assertEqual(own["k"][0], "")
        # ohne k bleiben die Kommentare
        self.stimme("Heili", "4" * N, b["token"])
        _, own, _ = anfrage(self.port, f"/api/stimme?name=Heili&token={b['token']}")
        self.assertEqual((own["f"], own["k"][2]), ("4" * N, "Runen gefallen mir"))

    def test_kommentare_pruefen_und_kuerzen(self):
        s, _, _ = self.stimme("Pavel", "3" * N, k=["x"] * (N - 1))
        self.assertEqual(s, 400)
        s, _, _ = self.stimme("Pavel", "3" * N, k="kein Array")
        self.assertEqual(s, 400)
        _, b, _ = self.stimme("Pavel", "3" * N, k=["a" * 500] + [""] * (N - 1))
        _, own, _ = anfrage(self.port, f"/api/stimme?name=Pavel&token={b['token']}")
        self.assertEqual(len(own["k"][0]), server.MAX_KOMMENTAR)

    def test_kommentare_nur_in_details(self):
        self.stimme("Zukk", "5" * N, k=["toll"] + [""] * (N - 1))
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertNotIn("kommentare", e)
        os.environ["ERGEBNIS_DETAILS"] = "1"
        try:
            _, e, _ = anfrage(self.port, "/api/ergebnis")
            self.assertEqual(e["kommentare"][0], ["toll"])
            self.assertEqual(e["kommentare"][1], [])
        finally:
            os.environ["ERGEBNIS_DETAILS"] = "0"


if __name__ == "__main__":
    unittest.main()
