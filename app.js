(() => {
  "use strict";

  const $ = (s) => document.querySelector(s);
  const SPEICHER_PW = "adventskalender-pw";
  const SPEICHER_OFFEN = "adventskalender-offen";
  // Feste, "zufällig" wirkende Reihenfolge der Türchen wie bei einem echten Kalender
  const REIHENFOLGE = [7, 15, 2, 21, 11, 4, 18, 1, 13, 24, 9, 16, 5, 20, 3, 12, 23, 8, 14, 6, 19, 10, 22, 17];

  let daten = null;

  // ---------- Hilfen ----------
  const speicher = {
    lesen(k) { try { return localStorage.getItem(k); } catch { return null; } },
    schreiben(k, v) { try { localStorage.setItem(k, v); } catch {} },
    loeschen(k) { try { localStorage.removeItem(k); } catch {} },
  };
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const normal = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9äöüß]/g, "");

  function toast(text) {
    const t = $("#hinweis");
    t.textContent = text;
    t.classList.add("zeigen");
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove("zeigen"), 2800);
  }

  // Datum in der Schweiz (Europe/Zurich)
  function heuteZuerich() {
    const teile = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" })
      .formatToParts(new Date()).reduce((o, p) => (o[p.type] = p.value, o), {});
    return { jahr: +teile.year, monat: +teile.month, tag: +teile.day };
  }
  function istOffenBar(tag) {
    if (window.KALENDER_VORSCHAU) return true; // nur in Davids privater Vorschau gesetzt
    const h = heuteZuerich();
    const jahr = daten.jahr || h.jahr;
    if (h.jahr > jahr) return true;
    if (h.jahr < jahr || h.monat < 12) return false;
    return h.tag >= tag;
  }

  // ---------- Entschlüsselung (AES-GCM, Schlüssel aus Passwort via PBKDF2) ----------
  async function entschluesseln(passwort) {
    const v = window.KALENDER_VERSCHLUESSELT;
    if (!v) throw new Error("keine-daten");
    const basis = await crypto.subtle.importKey("raw", new TextEncoder().encode(passwort), "PBKDF2", false, ["deriveKey"]);
    const schluessel = await crypto.subtle.deriveKey(
      { name: "PBKDF2", salt: b64(v.salt), iterations: v.iter, hash: "SHA-256" },
      basis, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
    const klar = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(v.iv) }, schluessel, b64(v.daten));
    return JSON.parse(new TextDecoder().decode(klar));
  }

  async function anmelden(passwort, still) {
    const knopf = $("#login-form button");
    knopf.disabled = true;
    $("#login-fehler").textContent = "";
    try {
      daten = await entschluesseln(passwort);
      if ($("#merken").checked || still) speicher.schreiben(SPEICHER_PW, passwort);
      zeigeKalender();
    } catch (e) {
      speicher.loeschen(SPEICHER_PW);
      if (!still) {
        $("#login-fehler").textContent = e.message === "keine-daten" ? "D Date fähled no." : "Das Passwort stimmt leider nöd.";
        $(".login-karte").classList.remove("wackeln");
        void $(".login-karte").offsetWidth;
        $(".login-karte").classList.add("wackeln");
      }
    } finally {
      knopf.disabled = false;
    }
  }

  // ---------- Kalender ----------
  function geoeffnete() {
    try { return new Set(JSON.parse(speicher.lesen(SPEICHER_OFFEN) || "[]")); } catch { return new Set(); }
  }
  function merkeGeoeffnet(tag) {
    const s = geoeffnete(); s.add(tag);
    speicher.schreiben(SPEICHER_OFFEN, JSON.stringify([...s]));
  }

  function zeigeKalender() {
    $("#login").hidden = true;
    $("#kalender").hidden = false;
    $("#titel").textContent = daten.titel || "Adventskalender";
    $("#untertitel").textContent = (window.KALENDER_VORSCHAU ? "Vorschau: alli Türli offe · " : "") + (daten.untertitel || "");
    zeichneRaster();
    aktualisiereCountdown();
    setInterval(() => { aktualisiereCountdown(); zeichneRaster(); }, 60_000);
  }

  function zeichneRaster() {
    const raster = $("#raster");
    const offen = geoeffnete();
    const h = heuteZuerich();
    raster.innerHTML = "";
    for (const tag of REIHENFOLGE) {
      const kannOffen = istOffenBar(tag);
      const b = document.createElement("button");
      b.className = "tuer" + (tag === 24 ? " gross" : "");
      if (!kannOffen) b.classList.add("zu");
      if (offen.has(tag) && kannOffen) b.classList.add("offen");
      if (h.monat === 12 && h.tag === tag && !offen.has(tag)) b.classList.add("heute");
      b.setAttribute("aria-label", `Türchen ${tag}` + (kannOffen ? "" : " (noch verschlossen)"));
      const tuer = (daten.tueren || []).find((t) => t.tag === tag) || {};
      b.innerHTML = `
        <span class="tuer-innen">${esc(tuer.symbol || "🎁")}</span>
        <span class="tuer-front"><span class="tuer-zahl">${tag}</span>${kannOffen ? "" : '<span class="schloss">🔒</span>'}</span>`;
      b.addEventListener("click", () => klickTuer(tag, b));
      raster.appendChild(b);
    }
  }

  function aktualisiereCountdown() {
    const h = heuteZuerich();
    const el = $("#countdown");
    if (h.monat === 12 && h.tag < 24) el.textContent = `No ${24 - h.tag} ${24 - h.tag === 1 ? "Tag" : "Täg"} bis Heiligabig ✨`;
    else if (h.monat === 12 && h.tag === 24) el.textContent = "Hüt isch Heiligabig ✨";
    else if (h.monat === 12) el.textContent = "Schöni Wiehnachte ✨";
    else el.textContent = "Am 1. Dezämber gahts los ✨";
  }

  function klickTuer(tag, knopf) {
    if (!istOffenBar(tag)) {
      const h = heuteZuerich();
      const rest = h.monat === 12 ? tag - h.tag : null;
      toast(rest ? `Geduld, miin Schazz. No ${rest} ${rest === 1 ? "Tag" : "Täg"} 💛` : "Das Türli isch no zue 💛");
      knopf.classList.remove("wackeln"); void knopf.offsetWidth; knopf.classList.add("wackeln");
      return;
    }
    const schonOffen = knopf.classList.contains("offen");
    knopf.classList.add("offen", "geoeffnet");
    knopf.classList.remove("heute");
    merkeGeoeffnet(tag);
    setTimeout(() => oeffneDialog(tag), schonOffen ? 0 : 750);
  }

  // ---------- Dialog & Türchen-Typen ----------
  function oeffneDialog(tag) {
    const t = (daten.tueren || []).find((x) => x.tag === tag) || { typ: "text", titel: "Überraschung", text: "Hier kommt bald etwas Schönes hin." };
    $("#dialog-tag").textContent = `${tag}. Dezämber`;
    $("#dialog-titel").textContent = t.titel || "";
    const inhalt = $("#dialog-inhalt");
    inhalt.innerHTML = "";
    (TYPEN[t.typ] || TYPEN.text)(inhalt, t);
    $("#dialog").hidden = false;
    $(".dialog-karte").scrollTop = 0;
    $(".dialog .schliessen").focus();
  }
  function schliesseDialog() {
    $("#dialog").hidden = true;
    $("#dialog-inhalt").innerHTML = ""; // stoppt laufende Spiele
  }

  const absatz = (text) => text ? `<p>${esc(text)}</p>` : "";
  const unterschrift = (t) => t.unterschrift ? `<p class="unterschrift">${esc(t.unterschrift)}</p>` : "";
  const bild = (t) => !t.bild ? "" : t.bild === "platzhalter"
    ? `<div style="aspect-ratio:4/3;border-radius:12px;margin-bottom:1rem;display:grid;place-items:center;background:linear-gradient(135deg,#f1e2c4,#e3cfa6);color:#7c2129;font-size:3rem">📷</div>`
    : `<img src="${esc(t.bild)}" alt="${esc(t.bildtext || "")}">`;

  function belohnung(el, t) {
    const d = document.createElement("div");
    d.className = "belohnung";
    d.innerHTML = bild({ bild: t.belohnungBild }) + absatz(t.belohnung || "Gschafft! 💛");
    el.appendChild(d);
    d.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  const TYPEN = {
    text(el, t) { el.innerHTML = absatz(t.text) + unterschrift(t); },
    foto(el, t) { el.innerHTML = bild(t) + absatz(t.text) + unterschrift(t); },
    gutschein(el, t) {
      el.innerHTML = `${absatz(t.text)}<div class="gutschein"><div class="gutschein-titel">${esc(t.gutscheinTitel || "Gutschii")}</div>
        <p><strong>${esc(t.gutschein || "")}</strong></p>${t.kleingedrucktes ? `<small>${esc(t.kleingedrucktes)}</small>` : ""}</div>${unterschrift(t)}`;
    },
    raetsel(el, t) {
      el.innerHTML = `${absatz(t.text)}<p><strong>${esc(t.frage)}</strong></p>
        <form class="raetsel-form"><input type="text" placeholder="Dini Antwort" aria-label="Antwort"><button type="submit">Prüefe</button></form>
        <p class="raetsel-rueckmeldung" aria-live="polite"></p>
        ${t.hinweis ? '<button type="button" class="hinweis-knopf">Chlinä Tipp?</button>' : ""}`;
      const antworten = [].concat(t.antwort || []).map(normal);
      const rueck = el.querySelector(".raetsel-rueckmeldung");
      let versuche = 0, geloest = false;
      el.querySelector("form").addEventListener("submit", (e) => {
        e.preventDefault();
        if (geloest) return;
        const eingabe = normal(el.querySelector("input").value);
        if (antworten.includes(eingabe) || (t.enthaelt && antworten.some((a) => a && eingabe.includes(a)))) {
          geloest = true;
          rueck.textContent = "Richtig! 🎉";
          belohnung(el, t);
        } else {
          versuche++;
          rueck.textContent = versuche > 2 && t.hinweis ? "No nöd ganz. Villicht hilft de Tipp?" : "No nöd ganz, probiers nomal 😊";
        }
      });
      const hk = el.querySelector(".hinweis-knopf");
      if (hk) hk.addEventListener("click", () => { hk.outerHTML = `<p><em>Tipp: ${esc(t.hinweis)}</em></p>`; });
    },
    spiel(el, t) {
      el.innerHTML = absatz(t.text);
      const feld = document.createElement("div");
      el.appendChild(feld);
      (SPIELE[t.spiel] || SPIELE.memory)(feld, t, () => belohnung(el, t));
    },
  };

  // ---------- Minispiele ----------
  const SPIELE = {
    memory(el, t, fertig) {
      const symbole = (t.symbole || ["🎄", "⛄", "🎁", "❤️", "⭐", "🍪", "🦌", "🔔"]).slice(0, 8);
      const karten = [...symbole, ...symbole].sort(() => Math.random() - .5);
      el.innerHTML = `<div class="spiel-status">Find alli Päärli. Züg: <span>0</span></div><div class="memory"></div>`;
      const gitter = el.querySelector(".memory"), zaehler = el.querySelector("span");
      let erste = null, sperre = false, zuege = 0, gefunden = 0;
      karten.forEach((s) => {
        const k = document.createElement("button");
        k.type = "button"; k.className = "karte"; k.textContent = s; k.setAttribute("aria-label", "verdeckte Karte");
        k.addEventListener("click", () => {
          if (sperre || k === erste || k.classList.contains("gefunden")) return;
          k.classList.add("sichtbar"); k.setAttribute("aria-label", s);
          if (!erste) { erste = k; return; }
          zaehler.textContent = ++zuege;
          if (erste.textContent === s) {
            erste.classList.add("gefunden"); k.classList.add("gefunden"); erste = null;
            if (++gefunden === symbole.length) setTimeout(fertig, 400);
          } else {
            sperre = true;
            const a = erste; erste = null;
            setTimeout(() => { a.classList.remove("sichtbar"); k.classList.remove("sichtbar"); a.setAttribute("aria-label", "verdeckte Karte"); k.setAttribute("aria-label", "verdeckte Karte"); sperre = false; }, 800);
          }
        });
        gitter.appendChild(k);
      });
    },

    sterne(el, t, fertig) {
      const ziel = t.ziel || 15, zeit = t.sekunden || 25;
      el.innerHTML = `<div class="fangfeld"><div class="fang-anzeige"><span>⭐ 0 / ${ziel}</span><span>⏱ ${zeit}s</span></div>
        <button type="button" class="fang-start">Los gahts</button></div>`;
      const feld = el.querySelector(".fangfeld");
      const [punkteEl, zeitEl] = el.querySelectorAll(".fang-anzeige span");
      const start = el.querySelector(".fang-start");
      start.addEventListener("click", () => {
        start.remove();
        let punkte = 0, rest = zeit, laeuft = true;
        const takt = setInterval(() => {
          if (!el.isConnected) return stopp();
          zeitEl.textContent = `⏱ ${--rest}s`;
          if (rest <= 0) { stopp(); verloren(); }
        }, 1000);
        const spawner = setInterval(() => { if (!el.isConnected) return stopp(); neuerStern(); }, 650);
        function stopp() { laeuft = false; clearInterval(takt); clearInterval(spawner); feld.querySelectorAll(".fang-objekt").forEach((o) => o.remove()); }
        function verloren() {
          const b = document.createElement("button");
          b.type = "button"; b.className = "fang-start"; b.textContent = "Nomal probiere";
          b.addEventListener("click", () => { b.remove(); SPIELE.sterne(el, t, fertig); });
          feld.appendChild(b);
        }
        function neuerStern() {
          if (!laeuft) return;
          const s = document.createElement("button");
          s.type = "button"; s.className = "fang-objekt";
          s.textContent = Math.random() < .2 ? "❤️" : "⭐";
          s.style.left = (8 + Math.random() * 84) + "%";
          s.style.top = (18 + Math.random() * 72) + "%";
          s.addEventListener("pointerdown", (e) => {
            e.preventDefault();
            if (!laeuft) return;
            punkte += s.textContent === "❤️" ? 2 : 1;
            s.remove();
            punkteEl.textContent = `⭐ ${Math.min(punkte, ziel)} / ${ziel}`;
            if (punkte >= ziel) { stopp(); fertig(); }
          });
          feld.appendChild(s);
          setTimeout(() => s.remove(), 1500);
        }
      });
    },

    spiegel(el, t, fertig) {
      // Beschlagener Spiegel: mit dem Finger frei wischen, bis das Bild sichtbar ist
      el.innerHTML = `<div class="spiel-status">Wüsch mit em Finger über de Spiegel.</div>
        <div class="spiegel"><img alt="${esc(t.bildtext || "")}"><canvas></canvas></div>`;
      const box = el.querySelector(".spiegel"), img = box.querySelector("img"), c = box.querySelector("canvas"), ctx = c.getContext("2d");
      let fertigGemeldet = false, zuletzt = null, striche = 0;
      img.onload = () => {
        c.width = img.naturalWidth > 900 ? 900 : img.naturalWidth;
        c.height = Math.round(c.width * img.naturalHeight / img.naturalWidth);
        const g = ctx.createLinearGradient(0, 0, c.width, c.height);
        g.addColorStop(0, "#dfe7ef"); g.addColorStop(1, "#b9c7d6");
        ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
        ctx.fillStyle = "rgba(255,255,255,.5)";
        for (let i = 0; i < 400; i++) { ctx.beginPath(); ctx.arc(Math.random() * c.width, Math.random() * c.height, Math.random() * 3 + .5, 0, Math.PI * 2); ctx.fill(); }
        ctx.fillStyle = "rgba(60,80,110,.55)"; ctx.font = `${Math.round(c.width / 14)}px "Dancing Script", cursive`; ctx.textAlign = "center";
        ctx.fillText("❤", c.width / 2, c.height / 2);
      };
      img.src = t.bild;
      const pos = (e) => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
      const wische = (e) => {
        if (fertigGemeldet) return;
        const [x, y] = pos(e);
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = c.width / 9; ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.beginPath(); ctx.moveTo(...(zuletzt || [x, y])); ctx.lineTo(x, y); ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
        zuletzt = [x, y];
        if (++striche % 15 === 0) pruefe();
      };
      const pruefe = () => {
        if (fertigGemeldet) return;
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        let frei = 0, n = 0;
        for (let i = 3; i < d.length; i += 64) { n++; if (d[i] < 40) frei++; }
        if (frei / n > .6) { fertigGemeldet = true; c.style.transition = "opacity 1s"; c.style.opacity = 0; setTimeout(fertig, 900); }
      };
      c.addEventListener("pointerdown", (e) => { c.setPointerCapture(e.pointerId); zuletzt = null; wische(e); });
      c.addEventListener("pointermove", (e) => { if (e.buttons || e.pointerType === "touch") wische(e); });
      c.addEventListener("pointerup", () => { zuletzt = null; pruefe(); });
    },

    wort(el, t, fertig) {
      // Buchstabensalat: Buchstaben in die richtige Reihenfolge tippen
      const wort = String(t.wort || "WEIHNACHTEN").toUpperCase();
      let buchstaben = [...wort].sort(() => Math.random() - .5);
      if (buchstaben.join("") === wort) buchstaben.reverse();
      el.innerHTML = `<div class="spiel-status">Tipp d Buechstabe i de richtige Reihefolg aa.</div>
        <p style="font-size:1.6rem;letter-spacing:.3em;min-height:2.2rem;font-weight:600" class="loesung"></p>
        <div class="buchstaben" style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:1rem"></div>
        <button type="button" class="hinweis-knopf zurueck">vo vorne</button>`;
      const loesung = el.querySelector(".loesung"), feld = el.querySelector(".buchstaben");
      let eingabe = "";
      const zeichne = () => {
        feld.innerHTML = "";
        buchstaben.forEach((b, i) => {
          const k = document.createElement("button");
          k.type = "button"; k.textContent = b; k.style.minWidth = "2.6rem";
          k.addEventListener("click", () => {
            k.disabled = true; k.style.visibility = "hidden";
            eingabe += b; loesung.textContent = eingabe;
            if (eingabe.length === wort.length) {
              if (eingabe === wort) { el.querySelector(".zurueck").remove(); fertig(); }
              else { loesung.textContent = eingabe + " ✗"; setTimeout(reset, 900); }
            }
          });
          feld.appendChild(k);
        });
      };
      const reset = () => { eingabe = ""; loesung.textContent = ""; zeichne(); };
      el.querySelector(".zurueck").addEventListener("click", reset);
      zeichne();
    },
  };

  // ---------- Schnee ----------
  function schnee() {
    const c = $("#schnee"), ctx = c.getContext("2d");
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let flocken = [];
    const groesse = () => {
      c.width = innerWidth * devicePixelRatio; c.height = innerHeight * devicePixelRatio;
      const n = Math.min(140, Math.round(innerWidth / 9));
      flocken = Array.from({ length: n }, () => ({ x: Math.random() * c.width, y: Math.random() * c.height, r: (Math.random() * 2.2 + .6) * devicePixelRatio, v: Math.random() * .6 + .3, w: Math.random() * Math.PI * 2 }));
    };
    groesse(); addEventListener("resize", groesse);
    (function tick() {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.fillStyle = "rgba(255,255,255,.8)";
      for (const f of flocken) {
        f.y += f.v * devicePixelRatio; f.w += .01; f.x += Math.sin(f.w) * .4 * devicePixelRatio;
        if (f.y > c.height) { f.y = -5; f.x = Math.random() * c.width; }
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      requestAnimationFrame(tick);
    })();
  }

  // ---------- Start ----------
  $("#login-form").addEventListener("submit", (e) => { e.preventDefault(); anmelden($("#passwort").value); });
  document.querySelectorAll("[data-schliessen]").forEach((x) => x.addEventListener("click", schliesseDialog));
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#dialog").hidden) schliesseDialog(); });
  $("#abmelden").addEventListener("click", () => { speicher.loeschen(SPEICHER_PW); location.reload(); });
  schnee();
  const gemerkt = speicher.lesen(SPEICHER_PW);
  if (gemerkt) anmelden(gemerkt, true); else $("#passwort").focus();
})();
