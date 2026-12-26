# SportClubEvo auf STAGE testen

Stand 26. Dezember 2026 · Build `b5b7dd80` · FC Allschwil · STAGE

Auf [STAGE anmelden](https://stage.sportclubevo.com/login), im Kopfbereich den Testverein prüfen und anschliessend die Links öffnen. Ausschliesslich fiktive Inhalte verwenden. Bei einer anderen Domain oder einem anderen Verein abbrechen. Die Ausgangswerte können sich nach Tests ändern.

## Rundgang mit einem Konto

| Bereich | Ausprobieren | Erwartetes Ergebnis |
| --- | --- | --- |
| [Vorfälle & Disziplin](https://stage.sportclubevo.com/dashboard/vorfaelle-disziplin) | Im Status von «Offene Fälle» auf «Alle Fälle» wechseln. [Überfällige Massnahme](https://stage.sportclubevo.com/dashboard/vorfaelle-disziplin?fall=82b901ae-ef97-423e-ab41-f59646ab13a0#akte), [Wiedereröffnung](https://stage.sportclubevo.com/dashboard/vorfaelle-disziplin?fall=82b901ae-ef97-423e-ab41-f59646ab13a5#akte) und [Archiv](https://stage.sportclubevo.com/dashboard/vorfaelle-disziplin?fall=82b901ae-ef97-423e-ab41-f59646ab13a6#akte) vergleichen. | Das freigeschaltete Testkonto hat zu Beginn sieben offene, einen abgeschlossenen und einen archivierten Fall. Eine fehlende Fallberechtigung schützt auch Suche, Zähler und Verlauf. |
| [Vereinsorganisation](https://stage.sportclubevo.com/dashboard/org-units) | Zwischen [Organigramm](https://stage.sportclubevo.com/dashboard/org-units?view=canvas) und [Liste](https://stage.sportclubevo.com/dashboard/org-units?view=list) wechseln. Ein Team und seine Haupteinheit prüfen. | Eine zusätzliche Zuordnung erhöht die Gesamtzahl der Teams nicht. Teams ohne eindeutige aktive Haupteinheit benötigen eine Klärung. |
| [Website & Teams](https://stage.sportclubevo.com/dashboard/org-units?view=website) | Einen öffentlichen Zweig mit übergeordneten Einheiten auswählen. «Organigramm» und «Teammenü» vergleichen. Die Vorschau ohne Speichern verlassen. | Die Vorschau enthält nur freigegebene Bezeichnungen der Auswahl. Ohne geeignete Auswahl bleibt die bestehende Website erhalten. Es wird nichts veröffentlicht. |
| [Zielgruppe](https://stage.sportclubevo.com/dashboard/org-units) | «Zielgruppe prüfen» öffnen und für zwei Einheiten eine Vorschau berechnen. | Die Auswertung zählt erreichbare Konten einmal und weist den Anteil über Erziehungsberechtigte aus. Kein Versand. |
| [Material & Inventar](https://stage.sportclubevo.com/vereinsleitung/material) | [Trainingsbälle Grösse 5](https://stage.sportclubevo.com/vereinsleitung/material?item=demo-inv-02#inventory) und [Mobile Tore](https://stage.sportclubevo.com/vereinsleitung/material?item=demo-inv-05#inventory) vergleichen. | Von neun Testartikeln liegen die Bälle unter dem Mindestbestand. Von sechs Toren sind anfangs vier verfügbar und zwei in Reparatur. |
| [Formulare & Freigaben](https://stage.sportclubevo.com/dashboard/formulare-freigaben) | [Materialantrag](https://stage.sportclubevo.com/dashboard/formulare-freigaben?item=demo-request-01#desk) öffnen, eine fiktive Notiz ergänzen, «Entwurf speichern» und neu laden. | Die Notiz und der Verlauf bleiben erhalten. Drei Vorlagen und drei private Entwürfe liegen vor. Ohne zweite berechtigte Person bleibt die Einreichung gesperrt. Die Bestätigung ist keine E-Signatur. |
| [Demo Sport · Dokumente](https://stage.sportclubevo.com/dashboard/sponsoring/61638448-968f-4a19-88e6-8b80ccae8a04#dokumente) | Den Bereich «Dokumente» und die Kategorien ansehen. Keine echten Verträge hochladen. | Nur die Sponsoring-Verwaltung hat Zugriff. Ohne erfolgreiche Prüfung des gleichen Dateiinhalts bleibt der Download gesperrt. Archivieren oder Wiederherstellen ersetzt keine Prüfung. |

## Änderungen mit fiktiven Daten prüfen

- **Fallakte** – «Vorfall erfassen» wählen und einen erfundenen Materialschaden erfassen. Die Akte in zwei Tabs öffnen. In einem Tab eine Notiz speichern, im zweiten eine andere. Beim zweiten Speichern muss ein Konflikt erscheinen. Neu laden, eine Massnahme abschliessen, den Abschluss begründen und die Akte wiedereröffnen. Die Einträge müssen im Verlauf bleiben.
- **Material** – Einen eigenen Testartikel mit sechs Stück anlegen. Zwei Stück in Reparatur geben und eines als repariert buchen. Nach dem Neuladen müssen fünf verfügbar und eines in Reparatur sein. Eine geänderte Inventurmenge muss erneut bestätigt werden.
- **Nur mit unabhängiger zweiter Berechtigung** – Eine Vorlage zuweisen, die Einreichung mit Begründung zurückgeben und nach Überarbeitung genehmigen. Bei einem Materialantrag genau eine Ausgabe im Bestand prüfen. Website-Entwürfe benötigen ebenfalls eine unabhängige Prüfung. Keine Rollen für einen Test erweitern.

## Grenzen des Nachweises

Die STAGE-Domain und die Testdaten wurden separat überprüft. Der verfügbare Browser erreichte auf STAGE die Anmeldung. Die angemeldeten Abläufe liefen lokal mit synthetischen Konten und einer isolierten Datenbank. Die Zugriffsprüfung ergab keine zweite geeignete Person für die Freigaben und nur eine aktive Teamsaison. Ein funktionsfähiger Dateiscanner auf STAGE ist noch nicht bestätigt. Keine Namen, Akteninhalte oder Dateien in Fehlerberichte übernehmen.
