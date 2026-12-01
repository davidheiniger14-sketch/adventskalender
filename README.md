# Adventskalender

24 Türchen, jedes öffnet sich erst an seinem Tag (Schweizer Zeit). Die Inhalte sind mit dem Passwort verschlüsselt (AES-GCM), damit sie im öffentlichen Repository niemand lesen kann.

- Inhalte bearbeiten: `inhalt.json` (liegt nicht im Repository)
- Verschlüsseln: `node werkzeuge/verschluesseln.mjs inhalt.json <passwort> daten.js`
- Türchen-Typen: `text`, `foto`, `raetsel`, `spiel` (`memory`, `sterne`, `wort`), `gutschein`
