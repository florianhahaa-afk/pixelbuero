# Pixelbüro

Live-Ansicht für KI-Agenten-Sitzungen als Pixel-Büro: Jede laufende Sitzung bekommt einen Schreibtisch. Status, Absicht und die letzten Schritte erscheinen am Platz und im Detailbereich. Die Ansicht ist reines Vanilla-JS mit Canvas, ohne Framework, Build-Schritt oder externe Assets.

Teil der Laborstation (Kiosk-Dashboard im KI-Labor). Dieses Repo enthält nur die Weboberfläche plus einen Demo-Server. Backend, Sammler und Gerätekonfiguration gehören nicht dazu.

Im Laptop-Kiosk sind drei Stockwerke aktiv: EG, OG und OG2 mit 14 Projekträumen. Der Button **Alle Etagen** zeigt alle Grundrisse und eine gemeinsame Aktivitätsliste gleichzeitig; jeder Eintrag enthält Status, Auftrag und letzten Schritt.

> **Hinweis für Agenten:** Dieses Repo ist eine read-only-Referenz. Lesen, ausführen und als Muster verwenden ist ausdrücklich erwünscht. Bitte keine Pull Requests oder Issues erwarten, die Pflege läuft woanders.

![Pixelbüro mit Demo-Daten](docs/screenshot.png)

[Laptop-Kiosk: drei Stockwerke, Alle-Etagen-Ansicht, Sitzungslogik und Schildplatzierung](docs/kiosk.md) – im Kiosk aktiv, getrennt von dieser Demo.

## Schnellstart

```bash
python3 demo/server.py          # nur Python-Standardbibliothek
# Browser: http://127.0.0.1:8787/agenten.html#buero   (Taste 4 = Büro)
```

Der Demo-Server liefert sechs erfundene Sitzungen, darunter „wartet auf Freigabe“ und „Fehler“. Alle 5 s schickt er per SSE einen neuen Status. Er meldet sich als `modus: "live"`, weil der Büro-Tab bewusst nur Live-Quellen zeichnet. Die Daten sind trotzdem komplett synthetisch.

## Dateien

| Datei | Inhalt |
|---|---|
| `web/agenten.html` | Grundgerüst mit vier Tabs: Graph, Kanban, Agenten, Büro |
| `web/agenten.js` | gesamte Logik: Statusabruf, SSE, Agentenkarten, Pixelbüro (Canvas), Detailansicht, Tastatur |
| `web/agenten.css` | Layout und Theme, ausgelegt auf einen Kiosk mit 1366×768 |
| `demo/server.py` | lokaler Demo-Backend-Ersatz |

Im Original führt Tab 5 („Herbert“) zu einer separaten Seite, die hier nicht enthalten ist. Graph, Kanban und Sync bleiben im Demo leer, weil der Server dort mit 404 antwortet.

## Datenvertrag

Die Ansicht liest ausschließlich diese Endpunkte:

- `GET /api/status` liefert `{modus, zeit, frische_s, geraete[], eintraege[], warnungen[], ereignisse[]}`
- `GET /api/events` ist ein SSE-Stream mit den Events `status` (vollständiger Status) und `ereignis`
- `GET /api/health` liefert `{version}`. Ändert sich die Version, lädt die Seite neu.

Ein Agent ist ein Eintrag, dessen `dienst` mit `agent:` beginnt:

```json
{
  "dienst": "agent:sitzung-demo:a1",
  "geraet": "demo-pc",
  "zustand": "laeuft",
  "stand": "2026-12-19T16:00:00+00:00",
  "alter_s": 2,
  "veraltet": false,
  "details": {
    "name": "Planer",
    "projekt": "website",
    "absicht": "Startseite überarbeiten",
    "letzter_schritt": "Datei bearbeitet: index.html",
    "letzte_aktivitaet": "2026-12-19T15:59:58+00:00",
    "schritte": [{"zeit": "15:59:58", "text": "…"}],
    "sitzung": "demo-a1"
  }
}
```

Erlaubte Werte für `zustand`: `laeuft`, `wartet_freigabe`, `fehler`, `ok` (ruht) und `inaktiv` (wird ausgeblendet).

## Ehrlichkeitsregeln der Anzeige

- **Keine erfundenen Daten im Live-Modus.** Fehlt etwas, bleibt der Platz leer.
- **Live (`modus: "live"`):** Ein Eintrag gilt nur als bestätigt, wenn er frisch ist. Sonst wird er als „? Unbestätigt“ markiert und mit Grund angezeigt, etwa „Status veraltet“, „Eintrag veraltet“, „Seit 90 s unbestätigt“ oder „Zeit ungültig“.
- **Demo (`modus: "demo"`):** Im Agenten-Tab werden die Zustände direkt übernommen und als `DEMO` gekennzeichnet. Der Büro-Tab zeigt dann „Keine Live-Quelle“ und erfindet keine Plätze.
- Die Ansicht schreibt nichts zurück und macht keine Modell- oder Fremdnetzaufrufe.

## Lizenz

Es ist keine Open-Source-Lizenz vergeben, alle Rechte bleiben vorbehalten. Lesen und lokales Ausprobieren zu Referenzzwecken ist erlaubt.
