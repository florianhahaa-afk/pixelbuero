# Pixelbüro im Laptop-Kiosk

> **Seit 21. Dezember 2026 im Laptop-Kiosk aktiv.** Die öffentliche Demo bleibt auf ihrem bisherigen Stand.

Das Pixelbüro zeigt Sitzungen auf drei Stockwerken: EG mit zwei Projekträumen sowie Bibliothek, Lounge, Herbert-Raum und Wissensraum; OG und OG2 mit je sechs Projekträumen. Zusammen sind 14 feste Projekträume verfügbar, auch wenn sie leer bleiben. Die Übersicht ist für 1600 × 900 und kleinere Laptopbildschirme mit 1366 oder 1280 Pixeln Breite ausgelegt.

## Anzeige lesen

- **EG · 6 von 6 Sitzungen** bedeutet, dass sechs Figuren im Erdgeschoss stehen; OG und OG2 können je sechs weitere Sitzungen enthalten. **● 2 aktiv gesamt** zählt laufende Arbeit im ganzen Büro.
- **◆** kennzeichnet eine Freigabe, **!** einen Fehler. Offene Kanban-Karten werden separat gezählt. **?** bedeutet, dass der aktuelle Zustand unbestätigt ist.
- Mit **Bild ↑/↓** wechselst du die Etage. Wähle eine Figur per Klick oder mit **Tab** und **Enter** aus. Rechts stehen der vollständige Name und die letzten Schritte.
- **Alle Etagen** öffnet eine zusätzliche, optionale Übersicht: alle drei Grundrisse und eine gemeinsame Aktivitätsliste auf einem Bildschirm. Der Wechsel ist manuell und bleibt erhalten, bis du zurückwechselst.

## Alle Etagen gleichzeitig

**Alle Etagen** ist optional und teilt den Bildschirm in ein 2×2-Raster: EG oben links, OG oben rechts, OG2 unten links und die Aktivitätsliste unten rechts. Jede Etagenkarte nennt Sitzungen, aktive und freie Plätze und zeigt den Grundriss mit Figuren und Schildern; die Treppen verweisen auf die Nachbaretage. Die Aktivitätsliste enthält alle Sitzungen, auch solche auf weiteren Seiten bei Überbelegung. Jeder Eintrag nennt Stockwerk, Projekt oder Figur und Status und zeigt zwei Detailzeilen: **Auftrag** und **letzter Schritt** (gekürzt; vollständig im Tooltip und in der Einzelansicht). Ein Klick auf einen Eintrag öffnet die passende Einzelansicht.

Ein Klick auf eine Etagenkarte wechselt in die Einzelansicht; **Alle Etagen** kehrt zurück. Leere Etagen bleiben per Klick oder mit **Bild ↑/↓** besuchbar. Der Modus liest dieselben Quellen und startet oder beendet keine Prozesse.

## Welche Figuren erscheinen?

Melden zwei Quellen dieselbe Sitzung auf demselben Gerät innerhalb einer Agentenfamilie, erscheint sie einmal. Ein frischer Befund hat Vorrang vor einem veralteten. Bei bestätigten Meldungen haben Freigaben und Fehler Vorrang. Bei gleicher Priorität entscheidet der jüngere Stand, danach die letzte gültige Aktivität. Bei Gleichstand entscheidet eine feste Sortierung. Zwei unterschiedliche Sitzungen im selben Projekt bleiben getrennt.

Ruhende Einmalaufträge und Unteragenten bekommen keine eigene Figur. Sobald sie arbeiten, eine Freigabe brauchen oder einen Fehler melden, erscheinen sie wieder. Bei Platzmangel zeigt die Liste rechts alle Sitzungen, deren Schild nicht mehr ins Bild passt. Wähle einen Eintrag per Klick oder mit **Tab** und **Enter**. Sobald alle Schilder wieder Platz haben, verschwindet die Liste automatisch.

Die Auswahl betrifft nur die Anzeige. Ohne Sitzungskennung lassen sich verschiedene Dienste nicht sicher zusammenführen. Laufwege sind symbolisch und zeigen keinen Arbeitsfortschritt.

## Wie die Schilder einen Platz finden

Das Büro prüft zuerst die gewünschte Position nahe der Figur. Ist sie belegt, sucht es an den Kanten benachbarter Hindernisse nach einer freien Fläche. Dabei zählt die Summe aus horizontalem und vertikalem Abstand. Die Suche bevorzugt den eigenen Raum. Im dicht belegten Wissensraum stehen kurze Namen an den Plätzen. Der vollständige Name bleibt im Detailbereich sichtbar.

**Beispiel:** Ein Scanner meldet eine Sitzung als ruhend. Eine zweite, aktuelle Quelle meldet für dieselbe Sitzung eine Freigabe. Das Büro zeigt eine Figur mit ◆. Eine weitere Sitzung im selben Projekt behält ihren eigenen Platz. Die Anzeige startet oder beendet keine Prozesse.
