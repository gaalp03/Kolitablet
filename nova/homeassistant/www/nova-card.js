/*
 * Nova kártya – Home Assistant Lovelace kártya a kolis tablethez.
 * Óra, időjárás, a kimondott kérdés és Nova válasza, nagy betűkkel,
 * a Kolitablet (index.html) sötét kinézetével.
 *
 * Külső függőség nincs (se HACS, se card-mod). A View Assist Companion App
 * (VACA) STT / TTS szenzoraiból és az assist_satellite entitásból dolgozik.
 *
 * Beállítások (mind opcionális):
 *   type: custom:nova-card
 *   satellite: assist_satellite.kolitablet   # VACA hangműhold
 *   stt: sensor.kolitablet_stt               # a kimondott kérdés szövege
 *   tts: sensor.kolitablet_tts               # Nova válaszának szövege
 *   intent: sensor.kolitablet_intent         # teljes válasz (ha a TTS szenzor 254 karakternél levágta)
 *   weather: weather.forecast_home           # ha nincs megadva, az első weather.* entitás
 *   name: Péter
 *   location: Budapest
 *   wake_word: Hey Jarvis                    # ez látszik a „Mondd, hogy …” sorban
 *   night: { start: "22:00", end: "05:55" }  # teljesen fekete kijelző (kérdésre felébred)
 *   kiosk: true                              # a kártya kitölti a teljes képernyőt (HA fejléc/oldalsáv felett)
 *   answer_seconds: 120                      # ennyi ideig marad kint a válasz, utána a mozgó gömb
 *
 * Ha az entitások nem léteznek a fenti néven, a kártya magától megkeresi
 * az első *_stt / *_tts szenzort és assist_satellite entitást.
 */
(function () {
  "use strict";

  var VERSION = "1.1.0";
  var TZ = "Europe/Budapest";

  /* ---------- Ikonok: ugyanazok, mint a Kolitablet index.html-ben ---------- */
  var CLOUD = "M7 18h10a4 4 0 0 0 .6-7.95A5.5 5.5 0 0 0 7.1 9.5 4.25 4.25 0 0 0 7 18z";
  var MOON = "M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z";
  var ICONS = {
    sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
    moon: '<path d="' + MOON + '"/>',
    cloud: '<path d="' + CLOUD + '"/>',
    partly: '<path d="M8 2.5V4M2.5 8H4M4.1 4.1l1 1M11.9 4.1l-1 1"/><path d="M4.8 11.3A3.6 3.6 0 1 1 11.3 6.5"/><g transform="translate(2.5 2) scale(.9)"><path d="' + CLOUD + '"/></g>',
    "partly-night": '<g transform="translate(-.5 -.5) scale(.6)"><path stroke-width="3" d="' + MOON + '"/></g><g transform="translate(2.5 2) scale(.9)"><path d="' + CLOUD + '"/></g>',
    rain: '<g transform="translate(0 -3)"><path d="' + CLOUD + '"/></g><path d="M8.5 18.5l-1 2.5M12.5 18.5l-1 2.5M16.5 18.5l-1 2.5"/>',
    snow: '<g transform="translate(0 -3)"><path d="' + CLOUD + '"/></g><path d="M8 19.5h.01M12 21h.01M16 19.5h.01M10 22.5h.01M14 22.5h.01" stroke-width="2.6"/>',
    storm: '<g transform="translate(0 -3)"><path d="' + CLOUD + '"/></g><path d="M12.5 14l-2.5 4h3.5l-2.5 4"/>',
    fog: '<g transform="translate(0 -4)"><path d="' + CLOUD + '"/></g><path d="M4 17.5h16M6 21h12"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    wind: '<path d="M3 8h11a3 3 0 1 0-3-3M3 12h16a3 3 0 1 1-3 3M3 16h8"/>',
    pin: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'
  };
  var WX_CLASS = { sun: "ic-sun", moon: "ic-moon", cloud: "ic-cloud", partly: "ic-sun", "partly-night": "ic-moon", rain: "ic-rain", snow: "ic-snow", storm: "ic-storm", fog: "ic-fog" };

  // Home Assistant időjárás-állapotok → ikon + magyar szöveg
  var HA_WX = {
    "clear-night": ["moon", "Derült"],
    cloudy: ["cloud", "Borult"],
    exceptional: ["storm", "Rendkívüli időjárás"],
    fog: ["fog", "Ködös"],
    hail: ["storm", "Jégeső"],
    lightning: ["storm", "Zivatar"],
    "lightning-rainy": ["storm", "Zivatar, eső"],
    partlycloudy: ["partly", "Részben felhős"],
    pouring: ["rain", "Felhőszakadás"],
    rainy: ["rain", "Eső"],
    snowy: ["snow", "Havazás"],
    "snowy-rainy": ["snow", "Havas eső"],
    sunny: ["sun", "Napos"],
    windy: ["cloud", "Szeles"],
    "windy-variant": ["cloud", "Szeles, felhős"]
  };

  // A hangműhold állapotai magyarul
  var SAT_LABEL = {
    listening: "Hallgatlak…",
    processing: "Gondolkodom…",
    responding: "Válaszolok…"
  };

  function svg(name, cls) {
    var body = ICONS[name];
    if (!body) return "";
    return '<svg class="' + (cls || "") + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + body + "</svg>";
  }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function num(v) { var n = Number(v); return v !== "" && v != null && isFinite(n) ? n : null; }
  function deg(v) { var n = num(v); return n == null ? "–" : Math.round(n) + "°"; }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function parseHM(s) {
    var m = /^(\d{1,2}):(\d{2})/.exec(String(s || ""));
    return m ? (+m[1]) * 60 + (+m[2]) : null;
  }
  function inWindow(min, start, end) {
    if (start == null || end == null) return false;
    return start <= end ? (min >= start && min < end) : (min >= start || min < end);
  }
  function usable(st) {
    return st && st.state && st.state !== "unknown" && st.state !== "unavailable" && st.state !== "";
  }

  /* ---------- Idő mindig budapesti szerint ---------- */
  var fmtParts, fmtLong, fmtShort, fmtDay;
  try {
    fmtParts = new Intl.DateTimeFormat("hu-HU", { timeZone: TZ, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23", weekday: "long" });
    fmtLong = new Intl.DateTimeFormat("hu-HU", { timeZone: TZ, year: "numeric", month: "long", day: "numeric" });
    fmtShort = new Intl.DateTimeFormat("hu-HU", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    fmtDay = new Intl.DateTimeFormat("hu-HU", { timeZone: TZ, weekday: "long" });
  } catch (e) { fmtParts = null; }
  var WEEKDAYS = ["vasárnap", "hétfő", "kedd", "szerda", "csütörtök", "péntek", "szombat"];

  function bpNow(date) {
    var d = date || new Date();
    if (!fmtParts) {
      return { h: d.getHours(), mi: d.getMinutes(), s: d.getSeconds(), weekday: WEEKDAYS[d.getDay()],
        long: d.getFullYear() + ". " + (d.getMonth() + 1) + ". " + d.getDate() + "." };
    }
    var p = {};
    fmtParts.formatToParts(d).forEach(function (x) { p[x.type] = x.value; });
    return { h: (+p.hour) % 24, mi: +p.minute, s: +p.second, weekday: p.weekday, long: fmtLong.format(d) };
  }
  function hhmm(date) { return fmtShort ? fmtShort.format(date) : pad(date.getHours()) + ":" + pad(date.getMinutes()); }
  function dayName(date, i) {
    if (i === 0) return "Ma";
    if (i === 1) return "Holnap";
    return cap(fmtDay ? fmtDay.format(date) : WEEKDAYS[date.getDay()]);
  }
  function greeting(h) {
    if (h >= 5 && h < 10) return "Jó reggelt";
    if (h >= 10 && h < 18) return "Szép napot";
    if (h >= 18 && h < 22) return "Jó estét";
    return "Jó éjszakát";
  }

  /* ---------- Stílus: a Kolitablet színei és arányai ---------- */
  var CSS = [
    ":host { display: block; }",
    ".root {",
    "  --bg: #070b14; --card: rgba(255,255,255,0.055); --card-border: rgba(255,255,255,0.09);",
    "  --text: #eef2ff; --soft: #cdd6f0; --muted: #93a0bd; --dim: #64748b;",
    "  --accent: #5eead4; --accent-2: #818cf8; --warn: #fbbf24; --radius: 1.3em;",
    "  position: relative; overflow: hidden; background: var(--bg); color: var(--text);",
    "  font-family: \"Inter\", \"Roboto\", \"Noto Sans\", system-ui, -apple-system, \"Segoe UI\", Arial, sans-serif;",
    "  -webkit-font-smoothing: antialiased; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent;",
    "  font-size: min(1.25vw, 2vh); height: calc(100vh - var(--header-height, 56px)); min-height: 30em;",
    "}",
    ".root.kiosk { position: fixed; inset: 0; z-index: 9; height: auto; }",
    "svg { display: block; }",
    ".bg { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }",
    ".blob { position: absolute; border-radius: 50%; will-change: transform; }",
    ".b1 { width: 60vw; height: 60vw; left: -15vw; top: -25vw; background: radial-gradient(circle, rgba(30,58,138,.62), rgba(30,58,138,0) 68%); animation: drift1 60s ease-in-out infinite alternate; }",
    ".b2 { width: 50vw; height: 50vw; right: -15vw; bottom: -25vw; background: radial-gradient(circle, rgba(15,118,110,.58), rgba(15,118,110,0) 68%); animation: drift2 75s ease-in-out infinite alternate; }",
    ".b3 { width: 35vw; height: 35vw; left: 40vw; top: 30vh; background: radial-gradient(circle, rgba(91,33,182,.38), rgba(91,33,182,0) 68%); animation: drift3 90s ease-in-out infinite alternate; }",
    "@keyframes drift1 { to { transform: translate(12vw, 10vh) scale(1.15); } }",
    "@keyframes drift2 { to { transform: translate(-10vw, -8vh) scale(1.1); } }",
    "@keyframes drift3 { to { transform: translate(-20vw, -15vh) scale(.85); } }",

    ".app { position: absolute; inset: 0; padding: 0.8em 1.4em; display: grid; gap: 1em;",
    "  grid-template-columns: minmax(0, 1fr) 34em; grid-template-rows: 15.5em minmax(0, 1fr); transition: transform 8s ease-in-out; }",
    ".card { position: relative; min-width: 0; min-height: 0; overflow: hidden; background: var(--card); border: 1px solid var(--card-border); border-radius: var(--radius); padding: 0.9em 1.1em; box-sizing: border-box; }",
    ".label { font-size: 0.9em; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); font-weight: 600; }",

    /* Óra */
    ".clock { display: flex; flex-direction: column; justify-content: center; padding-left: .3em; min-width: 0; }",
    ".greet { font-size: 1.9em; font-weight: 600; line-height: 1.2; color: var(--accent); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".time { font-size: 9.6em; font-weight: 800; line-height: .95; letter-spacing: -.03em; font-variant-numeric: tabular-nums; white-space: nowrap; margin-left: -.25rem;",
    "  background: linear-gradient(180deg, #fff 30%, #b6c2e2); -webkit-background-clip: text; background-clip: text; color: transparent; }",
    ".time .sec { font-size: .32em; font-weight: 400; letter-spacing: 0; margin-left: .6rem; color: var(--muted); -webkit-text-fill-color: var(--muted); }",
    ".date { font-size: 1.85em; color: var(--soft); margin-top: .3em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".date b { font-weight: 600; color: #fff; }",

    /* Időjárás */
    ".weather { display: flex; flex-direction: column; gap: .45em; }",
    ".wx-head { display: flex; align-items: center; gap: .3em; }",
    ".wx-head svg { width: 1em; height: 1em; color: var(--muted); }",
    ".wx-now { display: flex; align-items: center; gap: .8em; min-height: 0; }",
    ".wx-icon { width: 4.6em; height: 4.6em; flex: none; } .wx-icon svg { width: 100%; height: 100%; }",
    ".temp { font-size: 4.4em; font-weight: 800; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }",
    ".temp small { font-size: .42em; font-weight: 400; color: var(--muted); vertical-align: .9em; margin-left: .15em; }",
    ".cond { font-size: 1.3em; color: var(--soft); line-height: 1.2; min-width: 0; }",
    ".cond .feels { display: block; font-size: .8em; color: var(--muted); margin-top: .15em; }",
    ".wx-meta { display: flex; gap: 1em; font-size: 1.05em; color: var(--muted); white-space: nowrap; }",
    ".wx-meta span { display: inline-flex; align-items: center; gap: .3em; } .wx-meta svg { width: 1.1em; height: 1.1em; } .wx-meta b { color: var(--text); font-weight: 600; }",
    ".forecast { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .5em; margin-top: auto; }",
    ".fc { background: rgba(255,255,255,.04); border-radius: .7em; padding: .3em .4em .35em; display: flex; flex-direction: column; align-items: center; gap: .1em; min-width: 0; }",
    ".fc .row2 { display: flex; align-items: center; gap: .35em; } .fc svg { width: 1.6em; height: 1.6em; flex: none; }",
    ".fc .d { font-size: .9em; color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }",
    ".fc .t { font-size: 1.05em; font-weight: 600; white-space: nowrap; font-variant-numeric: tabular-nums; } .fc .t span { color: var(--muted); font-weight: 400; }",
    ".wx-empty { color: var(--muted); font-size: 1.2em; margin: auto 0; }",
    ".ic-sun { color: #fcd34d; } .ic-moon { color: #c7d2fe; } .ic-cloud { color: #b9c7de; } .ic-rain { color: #60a5fa; } .ic-snow { color: #e0f2fe; } .ic-storm { color: #facc15; } .ic-fog { color: #9fb0c8; }",

    /* Nova: kérdés + válasz */
    ".nova { grid-column: 1 / span 2; display: flex; flex-direction: column; gap: .7em; padding: 1.2em 1.6em;",
    "  background: linear-gradient(120deg, rgba(94,234,212,.11), rgba(129,140,248,.11)); border-color: rgba(129,140,248,.3); transition: border-color .4s, box-shadow .4s; }",
    ".nova.active { border-color: rgba(94,234,212,.75); box-shadow: 0 0 2.2em rgba(94,234,212,.25) inset; }",
    ".n-head { display: flex; align-items: center; gap: .8em; min-width: 0; }",
    ".orb { width: 2.6em; height: 2.6em; flex: none; border-radius: 50%; position: relative; }",
    ".orb::before, .orb::after { content: \"\"; position: absolute; inset: 0; border-radius: 50%; }",
    ".orb::before { background: conic-gradient(from 0deg, var(--accent), transparent 40%, var(--accent-2), transparent 85%, var(--accent)); animation: spin 6s linear infinite;",
    "  -webkit-mask: radial-gradient(circle, transparent 55%, #000 57%); mask: radial-gradient(circle, transparent 55%, #000 57%); }",
    ".orb::after { inset: 32%; background: var(--accent); box-shadow: 0 0 1em var(--accent); animation: breathe 4s ease-in-out infinite; }",
    ".nova.active .orb::before { animation-duration: 1.2s; } .nova.active .orb::after { animation-duration: 1s; }",
    "@keyframes spin { to { transform: rotate(360deg); } } @keyframes breathe { 50% { transform: scale(.7); opacity: .6; } }",
    ".n-title { font-size: 1.6em; font-weight: 700; white-space: nowrap; }",
    ".n-status { margin-left: auto; font-size: 1.25em; color: var(--muted); white-space: nowrap; display: flex; align-items: center; gap: .45em; }",
    ".n-status svg { width: 1.2em; height: 1.2em; }",
    ".nova.active .n-status { color: var(--accent); font-weight: 700; }",
    ".n-q { font-size: 2.6em; line-height: 1.25; color: var(--soft); font-style: italic; overflow-wrap: anywhere;",
    "  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; flex-shrink: 0; }",
    ".n-q .who { font-style: normal; font-size: .55em; letter-spacing: .12em; text-transform: uppercase; color: var(--muted); font-weight: 700; display: block; margin-bottom: .15em; }",
    ".n-a { font-size: 3.8em; line-height: 1.22; font-weight: 600; color: var(--text); overflow-wrap: anywhere; min-height: 0;",
    "  display: -webkit-box; -webkit-line-clamp: var(--lines, 4); -webkit-box-orient: vertical; overflow: hidden; }",
    ".n-a.long { font-size: 3em; --lines: 5; } .n-a.xlong { font-size: 2.3em; --lines: 7; }",
    ".n-hint b { color: var(--accent); font-weight: 700; }",

    /* Színpad: csendben nagy gömb, beszélgetés közben a szöveg */
    ".n-stage { position: relative; flex: 1; min-height: 0; }",
    ".n-idle, .n-talk { position: absolute; inset: 0; display: flex; flex-direction: column; transition: opacity .6s ease; }",
    ".n-talk { gap: .7em; }",
    ".n-idle { align-items: center; justify-content: center; gap: 1.4em; opacity: 0; pointer-events: none; }",
    ".nova.mode-orb .n-idle { opacity: 1; pointer-events: auto; }",
    ".nova.mode-orb .n-talk { opacity: 0; pointer-events: none; }",
    ".nova.mode-orb .n-head .orb { display: none; }",
    ".n-idle .n-hint { font-size: 2.2em; color: var(--muted); text-align: center; }",
    ".nova.st-listening .n-idle .n-hint { color: var(--accent); font-weight: 700; }",
    ".n-last { font-size: 1.05em; color: var(--dim); text-align: center; max-width: 80%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }",
    ".n-talk .n-hint { font-size: 2.4em; color: var(--muted); margin: auto 0; }",

    /* A nagy gömb: forgó, elmosott színrétegek + lassú „lélegzés” */
    ".big-orb { position: relative; width: 17em; height: 17em; flex: none; --spin: 18s; --breath: 6s; --glow: .55; }",
    ".nova.st-listening .big-orb { --spin: 4s; --breath: 1.3s; --glow: 1; }",
    ".big-orb .glow { position: absolute; inset: -32%; border-radius: 50%; opacity: var(--glow); transition: opacity .6s;",
    "  background: radial-gradient(circle, rgba(94,234,212,.42) 0%, rgba(129,140,248,.22) 38%, rgba(129,140,248,0) 68%); animation: glowpulse var(--breath) ease-in-out infinite; }",
    ".big-orb .core { position: absolute; inset: 0; border-radius: 50%; overflow: hidden; isolation: isolate; background: #0a1324;",
    "  box-shadow: inset 0 0 2.5em rgba(94,234,212,.35), 0 0 3em rgba(94,234,212,.22); animation: breathe-orb var(--breath) ease-in-out infinite; }",
    ".big-orb .l { position: absolute; border-radius: 50%; will-change: transform; }",
    ".big-orb .l1 { inset: -25%; background: conic-gradient(from 0deg, #5eead4, #818cf8, #a855f7, #22d3ee, #5eead4); filter: blur(1.8em); opacity: .9; animation: spin var(--spin) linear infinite; }",
    ".big-orb .l2 { inset: -10%; background: conic-gradient(from 120deg, rgba(34,211,238,0), rgba(34,211,238,.9) 18%, rgba(34,211,238,0) 36%, rgba(168,85,247,.85) 60%, rgba(168,85,247,0) 80%);",
    "  filter: blur(1.4em); mix-blend-mode: screen; animation: spin calc(var(--spin) * .65) linear infinite reverse; }",
    ".big-orb .l3 { width: 55%; height: 55%; left: 12%; top: 15%; background: radial-gradient(circle, rgba(238,242,255,.55), rgba(94,234,212,0) 70%);",
    "  filter: blur(.8em); mix-blend-mode: screen; animation: wander calc(var(--spin) * .6) ease-in-out infinite alternate; }",
    ".big-orb .shine { position: absolute; inset: 0; border-radius: 50%;",
    "  background: radial-gradient(circle at 34% 26%, rgba(255,255,255,.5), rgba(255,255,255,0) 26%), radial-gradient(circle at 50% 115%, rgba(7,11,20,.55), rgba(7,11,20,0) 60%); }",
    ".big-orb .ring { position: absolute; inset: 0; border-radius: 50%; border: .15em solid rgba(94,234,212,.6); opacity: 0; }",
    ".nova.st-listening .big-orb .ring { animation: ripple 1.6s ease-out infinite; }",
    ".nova.st-listening .big-orb .ring.r2 { animation-delay: .8s; }",
    "@keyframes breathe-orb { 0%, 100% { transform: scale(.97); } 50% { transform: scale(1.03); } }",
    ".nova.st-listening .big-orb .core { animation-name: breathe-loud; }",
    "@keyframes breathe-loud { 0%, 100% { transform: scale(.96); } 50% { transform: scale(1.07); } }",
    "@keyframes glowpulse { 0%, 100% { transform: scale(.92); } 50% { transform: scale(1.06); } }",
    "@keyframes wander { 0% { transform: translate(0, 0); } 33% { transform: translate(45%, 20%); } 66% { transform: translate(15%, 55%); } 100% { transform: translate(-10%, 30%); } }",
    "@keyframes ripple { 0% { transform: scale(1); opacity: .7; } 100% { transform: scale(1.45); opacity: 0; } }",
    ".n-foot { margin-top: auto; font-size: 1em; color: var(--dim); }",
    ".warn { color: var(--warn); }",

    /* Éjszaka: teljesen fekete */
    ".night-cover { display: none; position: absolute; inset: 0; background: #000; }",
    ".root.night .night-cover { display: block; }",
    ".root.night .bg, .root.night .app { display: none; }"
  ].join("\n");

  var DEFAULTS = {
    satellite: "assist_satellite.kolitablet",
    stt: "sensor.kolitablet_stt",
    tts: "sensor.kolitablet_tts",
    intent: "sensor.kolitablet_intent",
    name: "Péter",
    location: "Budapest",
    wake_word: "Hey Jarvis",
    night: { start: "22:00", end: "05:55" },
    kiosk: true,
    wake_seconds: 90,       // éjjel ennyi ideig látszik a válasz
    answer_seconds: 120,    // ennyi ideig marad kint a válasz, utána a gömb jön vissza
    shift_minutes: 3        // beégés elleni eltolás
  };

  class NovaCard extends HTMLElement {
    constructor() {
      super();
      this._cfg = Object.assign({}, DEFAULTS);
      this._turn = null;          // folyamatban lévő beszélgetés
      this._shown = null;         // { q, a, at }
      this._forecast = null;
      this._fcUnsub = null;
      this._fcEntity = null;
      this._wakeUntil = 0;
      this._lastSat = null;
      this._lastMinute = -1;
      this._peekUntil = 0;
      this._nv = {};              // a Nova rész utoljára kirajzolt értékei
    }

    setConfig(config) {
      this._cfg = Object.assign({}, DEFAULTS, config || {});
      if (this._root) this._render(true);
    }

    getCardSize() { return 12; }
    getGridOptions() { return { columns: "full", rows: "auto" }; }

    connectedCallback() {
      if (!this._root) this._build();
      this._tickTimer = setInterval(this._tick.bind(this), 1000);
      var self = this;
      (function scheduleShift() {
        self._shiftTimer = setTimeout(function () { self._shift(); scheduleShift(); },
          Math.max(1, num(self._cfg.shift_minutes) || 3) * 60000);
      })();
      this._tick();
      this._subscribeForecast();
    }

    disconnectedCallback() {
      clearInterval(this._tickTimer);
      clearTimeout(this._shiftTimer);
      this._unsubscribeForecast();
    }

    set hass(hass) {
      var first = !this._hass;
      this._hass = hass;
      if (!this._root) this._build();
      this._resolveEntities();
      this._trackConversation();
      if (first || this._fcEntity !== this._ent.weather) this._subscribeForecast();
      this._render(false);
    }

    /* ----- Felépítés ----- */
    _build() {
      var sr = this.attachShadow({ mode: "open" });
      sr.innerHTML = "<style>" + CSS + "</style>" +
        '<div class="root">' +
        '<div class="bg"><div class="blob b1"></div><div class="blob b2"></div><div class="blob b3"></div></div>' +
        '<div class="app">' +
        '  <div class="clock"><div class="greet"></div><div class="time"></div><div class="date"></div></div>' +
        '  <div class="card weather"></div>' +
        '  <div class="card nova"></div>' +
        "</div>" +
        '<div class="night-cover"></div>' +
        "</div>";
      this._root = sr.querySelector(".root");
      this._el = {
        app: sr.querySelector(".app"),
        greet: sr.querySelector(".greet"),
        time: sr.querySelector(".time"),
        date: sr.querySelector(".date"),
        weather: sr.querySelector(".weather"),
        nova: sr.querySelector(".nova")
      };
      this._buildNova();
      // Éjjel koppintásra 30 másodpercre előjön a kijelző
      var self = this;
      sr.querySelector(".night-cover").addEventListener("click", function () {
        self._wakeUntil = Date.now() + 30000;
        self._tick();
      });
    }

    _buildNova() {
      var n = this._el.nova;
      n.innerHTML =
        '<div class="n-head"><div class="orb"></div><div class="n-title">Nova</div><div class="n-status"></div></div>' +
        '<div class="n-stage">' +
        '  <div class="n-idle">' +
        '    <div class="big-orb"><div class="glow"></div>' +
        '      <div class="core"><div class="l l1"></div><div class="l l2"></div><div class="l l3"></div><div class="shine"></div></div>' +
        '      <div class="ring"></div><div class="ring r2"></div></div>' +
        '    <div class="n-hint"></div><div class="n-last"></div>' +
        "  </div>" +
        '  <div class="n-talk"></div>' +
        "</div>";
      this._el.status = n.querySelector(".n-status");
      this._el.hint = n.querySelector(".n-idle .n-hint");
      this._el.last = n.querySelector(".n-last");
      this._el.talk = n.querySelector(".n-talk");
      // Csendben a gömbre koppintva 30 másodpercre előjön az utolsó válasz
      var self = this;
      n.addEventListener("click", function () {
        if (n.classList.contains("mode-orb") && self._shown && (self._shown.q || self._shown.a)) {
          self._peekUntil = Date.now() + 30000;
          self._renderNova();
        }
      });
    }

    _resolveEntities() {
      var st = this._hass.states;
      var c = this._cfg;
      function pick(wanted, test) {
        if (wanted && st[wanted]) return wanted;
        var ids = Object.keys(st).filter(test).sort();
        return ids.length ? ids[0] : wanted;
      }
      this._ent = {
        satellite: pick(c.satellite, function (id) { return id.indexOf("assist_satellite.") === 0; }),
        stt: pick(c.stt, function (id) { return /^sensor\..*_stt$/.test(id); }),
        tts: pick(c.tts, function (id) { return /^sensor\..*_tts$/.test(id); }),
        intent: pick(c.intent, function (id) { return /^sensor\..*_intent$/.test(id); }),
        weather: pick(c.weather, function (id) { return id.indexOf("weather.") === 0; })
      };
    }

    _state(key) { return this._ent && this._hass ? this._hass.states[this._ent[key]] : null; }

    _answerText() {
      var tts = this._state("tts");
      var a = usable(tts) ? tts.state : "";
      // A TTS szenzor 254 karakternél levág – ilyenkor a teljes szöveg az intent szenzorban van
      if (/\.\.$/.test(a)) {
        var it = this._state("intent");
        var full = it && it.attributes && it.attributes.intent_output && it.attributes.intent_output.response &&
          it.attributes.intent_output.response.speech && it.attributes.intent_output.response.speech.plain &&
          it.attributes.intent_output.response.speech.plain.speech;
        if (full && full.indexOf(a.slice(0, -2)) === 0) a = full;
      }
      return a;
    }

    /* ----- Beszélgetés követése a hangműhold állapota alapján ----- */
    _trackConversation() {
      var sat = this._state("satellite");
      var s = sat ? sat.state : null;
      var stt = this._state("stt");
      var tts = this._state("tts");

      if (!this._shown) {
        // Induláskor az utolsó kérdés-válasz pár
        var at = tts && usable(tts) ? new Date(tts.last_changed) : null;
        this._shown = { q: usable(stt) ? stt.state : "", a: this._answerText(), at: at };
      }

      if (s !== this._lastSat) {
        var prev = this._lastSat;
        this._lastSat = s;
        if (s === "listening" && prev !== "listening") {
          this._turn = { start: Date.now(), phase: "listening", sawProcessing: false,
            stt0: stt ? stt.last_changed : null, tts0: tts ? tts.last_changed : null };
          this._wake();
        } else if (this._turn && (s === "processing" || s === "responding")) {
          this._turn.phase = s;
          this._turn.sawProcessing = true;
          this._wake();
        } else if (this._turn && (s === "idle" || s === "unavailable" || s == null)) {
          var t = this._turn;
          this._turn = null;
          var sttChanged = stt && stt.last_changed !== t.stt0;
          var ttsChanged = tts && tts.last_changed !== t.tts0;
          if (t.sawProcessing || sttChanged || ttsChanged) {
            this._shown = { q: usable(stt) ? stt.state : "", a: this._answerText(), at: new Date() };
            this._wake();
          }
        }
      }
      if (this._turn) {
        // Menet közben: a kérdés megjelenik, amint az STT kész; a válasz, amint a TTS elindul
        var q = (this._turn.sawProcessing || (stt && stt.last_changed !== this._turn.stt0)) && usable(stt) ? stt.state : "";
        var a = (this._turn.phase === "responding" || (tts && tts.last_changed !== this._turn.tts0)) ? this._answerText() : "";
        this._turn.q = q;
        this._turn.a = a;
      }
    }

    _wake() {
      this._wakeUntil = Math.max(this._wakeUntil, Date.now() + (num(this._cfg.wake_seconds) || 90) * 1000);
    }

    /* ----- Időjárás előrejelzés (HA websocket) ----- */
    _subscribeForecast() {
      if (!this._hass || !this._hass.connection || !this.isConnected) return;
      var ent = this._ent && this._ent.weather;
      if (!ent || !this._hass.states[ent]) return;
      if (this._fcUnsub && this._fcEntity === ent) return;
      this._unsubscribeForecast();
      this._fcEntity = ent;
      var self = this;
      this._fcUnsub = this._hass.connection.subscribeMessage(function (msg) {
        self._forecast = (msg && msg.forecast) || null;
        self._renderWeather();
      }, { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: ent }).catch(function () {
        self._fcUnsub = null;
      });
    }

    _unsubscribeForecast() {
      if (this._fcUnsub) {
        this._fcUnsub.then(function (unsub) { if (typeof unsub === "function") unsub(); }).catch(function () {});
        this._fcUnsub = null;
      }
    }

    /* ----- Megjelenítés ----- */
    _tick() {
      if (!this._root) return;
      var n = bpNow();
      var c = this._cfg;
      this._root.classList.toggle("kiosk", c.kiosk !== false);
      var night = c.night && inWindow(n.h * 60 + n.mi, parseHM(c.night.start), parseHM(c.night.end));
      var awake = this._turn || Date.now() < this._wakeUntil;
      this._root.classList.toggle("night", !!night && !awake);
      if (night && !awake) { this._lastMinute = -1; return; }

      this._el.time.innerHTML = pad(n.h) + ":" + pad(n.mi) + '<span class="sec">' + pad(n.s) + "</span>";
      if (n.mi !== this._lastMinute) {
        this._lastMinute = n.mi;
        this._el.greet.textContent = greeting(n.h) + ", " + (c.name || "Péter");
        this._el.date.innerHTML = esc(n.long) + " · <b>" + esc(cap(n.weekday)) + "</b>";
      }
      this._renderNova();
    }

    _render() {
      if (!this._root || !this._hass) return;
      this._tick();
      this._renderWeather();
      this._renderNova();
    }

    _renderWeather() {
      if (!this._el) return;
      var w = this._state("weather");
      var c = this._cfg;
      var head = '<div class="wx-head">' + svg("pin") + '<span class="label">' + esc(c.location || "Budapest") + "</span></div>";
      if (!w || !usable(w)) {
        this._el.weather.innerHTML = head + '<div class="wx-empty">Nincs időjárás-adat. Adj meg egy <b>weather.*</b> entitást a kártya beállításában.</div>';
        return;
      }
      var a = w.attributes || {};
      var map = HA_WX[w.state] || ["cloud", cap(w.state)];
      var icon = map[0];
      var h = bpNow().h;
      if (h >= 19 || h < 6) { if (icon === "sun") icon = "moon"; if (icon === "partly") icon = "partly-night"; }
      var unit = a.temperature_unit || "°C";
      var fc = Array.isArray(this._forecast) ? this._forecast.slice(0, 3) : [];
      var today = fc[0] || {};
      var high = today.temperature, low = today.templow;
      var rain = num(today.precipitation_probability);
      var wind = num(a.wind_speed);
      var windUnit = a.wind_speed_unit || "km/h";

      var html = head +
        '<div class="wx-now"><div class="wx-icon ' + (WX_CLASS[icon] || "") + '">' + svg(icon) + "</div>" +
        '<div class="temp">' + deg(a.temperature) + "<small>" + esc(unit.replace("°", "")) + "</small></div>" +
        '<div class="cond">' + esc(map[1]) +
        (num(a.apparent_temperature) != null ? '<span class="feels">Hőérzet ' + deg(a.apparent_temperature) + "</span>" : "") +
        "</div></div>" +
        '<div class="wx-meta">' +
        (high != null || low != null ? "<span>Max <b>" + deg(high) + "</b> · Min <b>" + deg(low) + "</b></span>" : "") +
        (rain != null ? "<span>" + svg("drop") + "<b>" + Math.round(rain) + "%</b></span>" : "") +
        (wind != null ? "<span>" + svg("wind") + "<b>" + Math.round(wind) + "</b> " + esc(windUnit) + "</span>" : "") +
        "</div>";
      if (fc.length > 1) {
        html += '<div class="forecast">' + fc.slice(0, 3).map(function (f, i) {
          var m = HA_WX[f.condition] || ["cloud", ""];
          var d = new Date(f.datetime);
          return '<div class="fc"><div class="d">' + esc(dayName(d, i)) + '</div><div class="row2"><span class="' + (WX_CLASS[m[0]] || "") + '">' +
            svg(m[0]) + '</span><span class="t">' + deg(f.temperature) + " <span>" + deg(f.templow) + "</span></span></div></div>";
        }).join("") + "</div>";
      }
      this._el.weather.innerHTML = html;
    }

    _renderNova() {
      if (!this._el || !this._el.talk || !this._hass) return;
      var c = this._cfg;
      var sat = this._state("satellite");
      var s = sat ? sat.state : null;
      var turn = this._turn;
      var phase = turn ? turn.phase : "idle";
      var now = Date.now();

      var status;
      if (!sat || s === "unavailable") status = '<span class="warn">A tablet mikrofonja nem elérhető</span>';
      else if (turn) status = svg("mic") + esc(SAT_LABEL[phase] || SAT_LABEL[s] || "Hallgatlak…");
      else status = '<span>Mondd: „' + esc(c.wake_word) + "”</span>";

      var q = "", a = "", at = null;
      if (turn) { q = turn.q || ""; a = turn.a || ""; }
      else if (this._shown) { q = this._shown.q || ""; a = this._shown.a || ""; at = this._shown.at; }

      // Gömb: csendben (ha a válasz már régi) és amíg még csak hallgat
      var fresh = at && !isNaN(at) && now - at.getTime() < (num(c.answer_seconds) || 120) * 1000;
      var orb;
      if (turn) orb = phase === "listening" && !q && !a;
      else orb = !(q || a) || (!fresh && now >= this._peekUntil);

      // Csendben a gömb alatti felirat elég, a fejlécben csak a hibát mutatjuk
      if (orb && !turn && sat && s !== "unavailable") status = "";
      var hint = turn ? "Hallgatlak…" : "Mondd: <b>„" + esc(c.wake_word) + "”</b>";
      var last = !turn && (q || a) && at && !isNaN(at) ? "Utolsó kérdés " + hhmm(at) + " · koppints a válaszért" : "";

      var talk;
      if (turn && !q && !a) {
        talk = '<div class="n-hint">' + (phase === "listening" ? "Mondd a kérdést…" : "Egy pillanat…") + "</div>";
      } else {
        var len = a.length;
        var cls = len > 220 ? "xlong" : len > 120 ? "long" : "";
        talk = (q ? '<div class="n-q"><span class="who">Te</span>„' + esc(q) + "”</div>" : "") +
          '<div class="n-a ' + cls + '">' + (a ? esc(a) : "…") + "</div>" +
          (at && !isNaN(at) ? '<div class="n-foot">Utolsó kérdés · ' + esc(hhmm(at)) + "</div>" : "");
      }

      // Csak azt írjuk át, ami változott, így a gömb animációja nem indul újra
      var nv = this._nv, el = this._el, nova = el.nova;
      var stCls = "st-" + (turn ? phase : "idle");
      if (nv.stCls !== stCls) {
        if (nv.stCls) nova.classList.remove(nv.stCls);
        nova.classList.add(stCls);
        nv.stCls = stCls;
      }
      nova.classList.toggle("active", !!turn);
      nova.classList.toggle("mode-orb", orb);
      if (nv.status !== status) { el.status.innerHTML = status; nv.status = status; }
      if (nv.hint !== hint) { el.hint.innerHTML = hint; nv.hint = hint; }
      if (nv.last !== last) { el.last.textContent = last; nv.last = last; }
      if (nv.talk !== talk) { el.talk.innerHTML = talk; nv.talk = talk; }
    }

    _shift() {
      if (!this._el) return;
      var max = 8;
      var dx = Math.round((Math.random() * 2 - 1) * max);
      var dy = Math.round((Math.random() * 2 - 1) * max);
      this._el.app.style.transform = "translate(" + dx + "px," + dy + "px)";
    }

    static getStubConfig() { return {}; }
  }

  if (!customElements.get("nova-card")) {
    customElements.define("nova-card", NovaCard);
    window.customCards = window.customCards || [];
    window.customCards.push({ type: "nova-card", name: "Nova kártya", description: "Óra, időjárás, kérdés és válasz a kolis tablethez" });
    console.info("%c NOVA-CARD %c " + VERSION + " ", "color:#070b14;background:#5eead4;font-weight:700", "color:#5eead4;background:#070b14");
  }
})();
