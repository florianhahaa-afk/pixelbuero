#!/usr/bin/env python3
"""Lokaler Demo-Server für das Pixelbüro (nur Standardbibliothek).

Liefert web/ aus und simuliert die drei Endpunkte, die die Ansicht braucht:
  GET /api/status   synthetischer Status (meldet modus "live", siehe status())
  GET /api/health   Versionsangabe
  GET /api/events   Server-Sent Events, sendet alle 5 s einen neuen Status

Alle Daten sind erfunden. Es gibt keine Netzwerk- oder Modellaufrufe.
Start:  python3 demo/server.py [port]   ->  http://127.0.0.1:8787/agenten.html#buero
"""
import json
import sys
import time
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent / "web"
VERSION = "demo"

AGENTEN = [
    # (sitzung, name, zustand, projekt, absicht, letzter_schritt)
    ("a1", "Planer", "laeuft", "website", "Startseite überarbeiten", "Datei bearbeitet: index.html"),
    ("b2", "Prüfer", "wartet_freigabe", "website", "Änderungen freigeben", "Wartet auf Freigabe"),
    ("c3", "Entwickler", "laeuft", "api", "Endpunkt /orders ergänzen", "Tests laufen: 14/14 grün"),
    ("d4", "Recherche", "ok", "doku", "Quellen sammeln", "Bericht gespeichert"),
    ("e5", "Betrieb", "fehler", "server", "Backup prüfen", "Backup-Job meldet Fehler"),
    ("f6", "Lokales Modell", "ok", "labor", "Bereit", "Modell geladen"),
]


def iso(dt):
    return dt.isoformat(timespec="seconds")


def status():
    jetzt = datetime.now(timezone.utc)
    eintraege = []
    for i, (sid, name, zustand, projekt, absicht, schritt) in enumerate(AGENTEN):
        aktiv = jetzt - timedelta(seconds=5 + i * 7)
        eintraege.append({
            "schema": "status.v1",
            "geraet": "demo-pc",
            "dienst": f"agent:sitzung-demo:{sid}",
            "zustand": zustand,
            "seit": iso(jetzt - timedelta(minutes=10 + i * 5)),
            "letzter_test": None,
            "fehler": "Backup-Ziel nicht erreichbar" if zustand == "fehler" else None,
            "quelle": "demo",
            "stand": iso(jetzt),
            "details": {
                "agent": "demo-sitzung",
                "name": name,
                "art": "lokal",
                "geraet": "demo-pc",
                "projekt": projekt,
                "absicht": absicht,
                "taetigkeit": "arbeitet" if zustand == "laeuft" else zustand,
                "letzter_schritt": schritt,
                "letzte_aktivitaet": iso(aktiv),
                "schritte": [
                    # chronologisch aufsteigend, wie vom echten Sammler
                    {"zeit": (aktiv - timedelta(seconds=30 * k)).strftime("%H:%M:%S"),
                     "text": f"Demo-Schritt {3 - k}"}
                    for k in (2, 1, 0)
                ],
                "modell": "demo-modell",
                "weg": "lokal",
                "sitzung": f"demo-{sid}",
            },
            "anzeige": zustand,
            "veraltet": False,
            "alter_s": 2,
            "empfangen": iso(jetzt),
        })
    # Der Büro-Tab zeigt absichtlich nur Live-Quellen (keine simulierten Plätze).
    # Damit die Demo etwas zeigt, meldet sich dieser Server als "live".
    # Alle Daten sind trotzdem erfunden.
    return {
        "modus": "live",
        "zeit": iso(jetzt),
        "frische_s": 120.0,
        "geraete": [{"id": "demo-pc", "name": "Demo-PC", "rolle": "Beispielgerät",
                     "eingebunden": True, "anzeige": "ok", "dienste": len(eintraege),
                     "frisch": len(eintraege), "fehler": [], "alter_s": 2}],
        "eintraege": eintraege,
        "konflikte": [],
        "warnungen": [],
        "ereignisse": [],
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(WEB), **kw)

    def json(self, obj, code=200):
        body = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        pfad = self.path.split("?")[0]
        if pfad == "/api/status":
            return self.json(status())
        if pfad == "/api/health":
            return self.json({"ok": True, "version": VERSION})
        if pfad == "/api/events":
            return self.sse()
        if pfad.startswith("/api/"):  # graph, kanban, sync: im Demo nicht enthalten
            return self.json({"fehler": "im Demo nicht enthalten"}, 404)
        if pfad in ("/", ""):
            self.path = "/agenten.html"
            pfad = self.path
        if pfad.endswith(".html"):
            datei = WEB / pfad.lstrip("/")
            if datei.is_file():
                body = datei.read_text("utf-8").replace("__LABORSTATION_VERSION__", VERSION).encode()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
                return
        return super().do_GET()

    def sse(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        try:
            while True:
                self.wfile.write(f"event: status\ndata: {json.dumps(status())}\n\n".encode())
                self.wfile.flush()
                time.sleep(5)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def log_message(self, *a):
        pass


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8787
    print(f"Pixelbüro-Demo: http://127.0.0.1:{port}/agenten.html#buero")
    ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
