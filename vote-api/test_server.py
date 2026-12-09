"""Tests der Abstimmungs-API: python3 -m unittest discover vote-api"""
import json, os, sys, tempfile, threading, unittest, urllib.request, urllib.error

sys.path.insert(0, os.path.dirname(__file__))
TMP = tempfile.mkdtemp()
os.environ["DATEN"] = TMP
os.environ["NAMEN"] = "Wladimir,Zukk,Heili,Pavel,Orkward,Bernhard,Dennis"
os.environ["ERGEBNIS_OFFEN"] = "1"
import server  # noqa: E402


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

    def stimme(self, name, f, token=""):
        return anfrage(self.port, "/api/stimme", {"name": name, "token": token, "f": f})

    def test_erste_stimme_gibt_token_und_zaehlt(self):
        s, b, _ = self.stimme("Wladimir", "4" + "0" * 50)
        self.assertEqual(s, 200)
        self.assertTrue(b["token"])
        self.assertEqual(b["ergebnis"]["summe"][0], 4)
        self.assertEqual(b["ergebnis"]["anzahl"][0], 1)
        self.assertEqual(b["ergebnis"]["personen"], 1)

    def test_aendern_nur_mit_token(self):
        _, b, _ = self.stimme("Zukk", "5" * 51)
        s, _, _ = self.stimme("zukk", "1" * 51)              # fremd, ohne Token
        self.assertEqual(s, 403)
        s, _, _ = self.stimme("Zukk", "1" * 51, "falsch")
        self.assertEqual(s, 403)
        s, b2, _ = self.stimme("Zukk", "2" * 51, b["token"])
        self.assertEqual(s, 200)
        self.assertEqual(b2["ergebnis"]["summe"][10], 2)
        self.assertEqual(b2["ergebnis"]["anzahl"][10], 1)

    def test_durchschnitt_mehrerer(self):
        self.stimme("Heili", "5" + "0" * 50)
        self.stimme("Pavel", "1" + "3" * 50)
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertEqual((e["summe"][0], e["anzahl"][0]), (6, 2))
        self.assertEqual((e["summe"][1], e["anzahl"][1]), (3, 1))
        self.assertEqual(e["personen"], 2)

    def test_eigene_stimme_lesen(self):
        _, b, _ = self.stimme("Orkward", "3" * 51)
        s, own, _ = anfrage(self.port, f"/api/stimme?name=Orkward&token={b['token']}")
        self.assertEqual((s, own["f"]), (200, "3" * 51))
        s, _, _ = anfrage(self.port, "/api/stimme?name=Orkward&token=x")
        self.assertEqual(s, 404)

    def test_ungueltige_eingaben(self):
        for name, f in [("", "1" * 51), ("<b>", "1" * 51), ("Wladimir", "6" * 51), ("Wladimir", "1" * 50), ("1abc", "1" * 51)]:
            s, _, _ = self.stimme(name, f)
            self.assertEqual(s, 400, (name, f))

    def test_leere_stimme_zaehlt_nicht(self):
        self.stimme("Dennis", "0" * 51)
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertEqual(e["personen"], 0)

    def test_nur_namen_der_liste(self):
        s, _, _ = self.stimme("Pawris", "3" * 51)
        self.assertEqual(s, 403)

    def test_anonym_gespeichert(self):
        self.stimme("Bernhard", "4" * 51)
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
            s, b, _ = self.stimme("Heili", "4" * 51)
            self.assertEqual(s, 200)
            self.assertNotIn("ergebnis", b)
            s, e, _ = anfrage(self.port, "/api/ergebnis")
            self.assertEqual(s, 403)
            self.assertNotIn("summe", e)
        finally:
            os.environ["ERGEBNIS_OFFEN"] = "1"

    def test_details_nur_mit_schalter(self):
        self.stimme("Zukk", "1" * 51)
        self.stimme("Pavel", "5" * 51)
        _, e, _ = anfrage(self.port, "/api/ergebnis")
        self.assertNotIn("einzeln", e)
        os.environ["ERGEBNIS_DETAILS"] = "1"
        try:
            _, e, _ = anfrage(self.port, "/api/ergebnis")
            self.assertEqual(e["einzeln"], ["5" * 51, "1" * 51])
            self.assertNotIn("zukk", json.dumps(e).lower())
        finally:
            os.environ["ERGEBNIS_DETAILS"] = "0"


if __name__ == "__main__":
    unittest.main()
