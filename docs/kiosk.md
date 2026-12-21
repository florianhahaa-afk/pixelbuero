# Pixelbüro im Laptop-Kiosk

> **Seit 21. Dezember 2026 im Laptop-Kiosk aktiv.** Die öffentliche Demo bleibt auf ihrem bisherigen Stand.

Das Pixelbüro zeigt Sitzungen auf mehreren Stockwerken. Die Übersicht ist für 1600 × 900 und kleinere Laptopbildschirme mit 1366 oder 1280 Pixeln Breite ausgelegt.

## Anzeige lesen

- **EG · 3 von 5 Sitzungen** bedeutet, dass drei Figuren im Erdgeschoss stehen und zwei auf anderen Etagen. **● 2 aktiv gesamt** zählt laufende Arbeit im ganzen Büro.
- **◆** kennzeichnet eine Freigabe, **!** einen Fehler. Offene Kanban-Karten werden separat gezählt. **?** bedeutet, dass der aktuelle Zustand unbestätigt ist.
- Mit **Bild ↑/↓** wechselst du die Etage. Wähle eine Figur per Klick oder mit **Tab** und **Enter** aus. Rechts stehen der vollständige Name und die letzten Schritte.

## Welche Figuren erscheinen?

Melden zwei Quellen dieselbe Sitzung auf demselben Gerät innerhalb einer Agentenfamilie, erscheint sie einmal. Ein frischer Befund hat Vorrang vor einem veralteten. Bei bestätigten Meldungen haben Freigaben und Fehler Vorrang. Bei gleicher Priorität entscheidet der jüngere Stand, danach die letzte gültige Aktivität. Bei Gleichstand entscheidet eine feste Sortierung. Zwei unterschiedliche Sitzungen im selben Projekt bleiben getrennt.

Ruhende Einmalaufträge und Unteragenten bekommen keine eigene Figur. Sobald sie arbeiten, eine Freigabe brauchen oder einen Fehler melden, erscheinen sie wieder. Bei Platzmangel zeigt die Liste rechts alle Sitzungen, deren Schild nicht mehr ins Bild passt. Wähle einen Eintrag per Klick oder mit **Tab** und **Enter**. Sobald alle Schilder wieder Platz haben, verschwindet die Liste automatisch.

Die Auswahl betrifft nur die Anzeige. Ohne Sitzungskennung lassen sich verschiedene Dienste nicht sicher zusammenführen. Laufwege sind symbolisch und zeigen keinen Arbeitsfortschritt.

## Wie die Schilder einen Platz finden

Das Büro prüft zuerst die gewünschte Position nahe der Figur. Ist sie belegt, sucht es an den Kanten benachbarter Hindernisse nach einer freien Fläche. Dabei zählt die Summe aus horizontalem und vertikalem Abstand. Die Suche bevorzugt den eigenen Raum. Im dicht belegten Wissensraum stehen kurze Namen an den Plätzen. Der vollständige Name bleibt im Detailbereich sichtbar.

**Beispiel:** Ein Scanner meldet eine Sitzung als ruhend. Eine zweite, aktuelle Quelle meldet für dieselbe Sitzung eine Freigabe. Das Büro zeigt eine Figur mit ◆. Eine weitere Sitzung im selben Projekt behält ihren eigenen Platz. Die Anzeige startet oder beendet keine Prozesse.
