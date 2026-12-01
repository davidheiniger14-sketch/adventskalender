// Verschlüsselt inhalt.json mit dem Passwort und schreibt daten.js
// Aufruf: node werkzeuge/verschluesseln.mjs <inhalt.json> <passwort> [ziel=daten.js]
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve, extname } from "node:path";
import { webcrypto as crypto } from "node:crypto";

const [quelle, passwort, ziel = "daten.js"] = process.argv.slice(2);
if (!quelle || !passwort) { console.error("Aufruf: node verschluesseln.mjs <inhalt.json> <passwort> [daten.js]"); process.exit(1); }

const inhalt = JSON.parse(readFileSync(quelle, "utf8"));
// Bilder als Dateipfad (relativ zu inhalt.json) werden eingebettet und so mitverschlüsselt
const ordner = dirname(resolve(quelle));
const typen = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif" };
for (const t of inhalt.tueren) for (const feld of ["bild", "belohnungBild"]) {
  const pfad = t[feld] && resolve(ordner, t[feld]);
  if (pfad && t[feld] !== "platzhalter" && !t[feld].startsWith("data:") && existsSync(pfad)) {
    t[feld] = `data:${typen[extname(pfad).toLowerCase()] || "image/jpeg"};base64,${readFileSync(pfad).toString("base64")}`;
  }
}
// Notizen (Schlüssel mit _) gehören nicht auf die Seite
const ohneNotizen = JSON.parse(JSON.stringify(inhalt, (k, v) => (k.startsWith("_") ? undefined : v)));
const klar = new TextEncoder().encode(JSON.stringify(ohneNotizen));

const iter = 300000;
const salt = crypto.getRandomValues(new Uint8Array(16));
const iv = crypto.getRandomValues(new Uint8Array(12));
const basis = await crypto.subtle.importKey("raw", new TextEncoder().encode(passwort), "PBKDF2", false, ["deriveKey"]);
const schluessel = await crypto.subtle.deriveKey({ name: "PBKDF2", salt, iterations: iter, hash: "SHA-256" }, basis, { name: "AES-GCM", length: 256 }, false, ["encrypt"]);
const geheim = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, schluessel, klar));

const b64 = (u) => Buffer.from(u).toString("base64");
const ausgabe = `// Verschlüsselte Inhalte des Adventskalenders. Ohne Passwort nicht lesbar.\nwindow.KALENDER_VERSCHLUESSELT = ${JSON.stringify({ iter, salt: b64(salt), iv: b64(iv), daten: b64(geheim) })};\n`;
writeFileSync(ziel, ausgabe);
// Versionsnummer in index.html erneuern, damit Handys keine alte Version aus dem Cache zeigen
const indexPfad = resolve(dirname(resolve(ziel)), "index.html");
if (existsSync(indexPfad)) {
  const v = Date.now().toString(36);
  writeFileSync(indexPfad, readFileSync(indexPfad, "utf8").replace(/\?v=[a-z0-9]+"/g, `?v=${v}"`));
}
console.log(`OK: ${ziel} (${(ausgabe.length / 1024).toFixed(0)} KB, ${ohneNotizen.tueren.length} Türchen)`);
