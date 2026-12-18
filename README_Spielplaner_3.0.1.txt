VfR Spielplaner 3.0.1 - Kompatibilitaetskorrektur

AENDERUNGEN
- logic.mjs: fehlende app.js-Exporte TEAM, mins, clock, summer, officialMatches, validate implementiert.
- Datenschema aus app.js (teamId, time, locationType, surface) beruecksichtigt.
- Konflikte: Platz/Slot, externe Gelaende, SGV-Herren-Sperre, Ligaspiel-Vorlauf und Spielzeiten.
- app.js: Dashboard direkt nach erfolgreicher Anmeldung initialisieren.
- sw.js: Cache-Version erhoeht; nicht mitgelieferte Dateien nicht mehr als Voraussetzung fuer Service-Worker-Installation.

DEPLOYMENT
Dateien im ZIP auf GitHub im bestehenden Spielplaner-Repository an den entsprechenden Stellen ersetzen.
Bestehende icon-192.png und icon-512.png im Repository NICHT loeschen.
Bestehende Firestore-Daten NICHT loeschen. Die GitHub-Daten bleiben unveraendert.
Die Datei github-store.mjs wird von der vorliegenden app.js nicht importiert und muss nicht ersetzt werden.

TESTGRENZEN
Node-Syntax und Logiktests erfolgreich. Kein Firebase-Live-Test, keine Browser-End-to-End-Pruefung und keine Pruefung der tatsaechlichen GitHub-Verteilung.
Firestore-Sicherheitsregeln wurden nicht bereitgestellt und daher nicht als serverseitig konfliktgesichert verifiziert.
Die neueren, ueber die vorhandene UI hinaus gewuenschten Spiele-Umschalter sind nicht Bestandteil dieser Kompatibilitaetskorrektur.
