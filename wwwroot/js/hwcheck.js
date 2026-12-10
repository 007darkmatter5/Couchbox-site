/*
 * Couchbox "How will it run?" - pure logic (no DOM, no network).
 * Works as a classic <script> (window.CouchboxCheck) and with require() in Node.
 *
 * What is in here:
 *   decodeBytes(bytes)            bytes of a dxdiag file -> text
 *   parseDxdiag(text)             text -> allow-listed hardware profile
 *   parseRenderer(r, v)           WebGL renderer string -> graphics guess
 *   guessFromBrowser(raw)         what a browser shares -> guess for rate()
 *   rate(profileOrGuess, ratings) -> plain result object for the page to draw
 *   describeProfile(profile)      -> [{label, value}] of exactly what we kept
 *   ALLOWED_FIELDS                the allow-list (the only things a profile may hold)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CouchboxCheck = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAX_BYTES = 6 * 1024 * 1024;
  var MAX_GPUS = 8;
  var NOT_DXDIAG_MSG = "This doesn't look like a dxdiag file. In dxdiag, click 'Save All Information' and choose that .txt file.";
  var UNREADABLE_LANGUAGE_MSG = "This looks like a dxdiag file, but in a Windows language we can't read yet. Please run dxdiag again with Windows set to English, or send us the language name.";

  /* ------------------------------------------------------------------ */
  /* The allow-list. A profile may hold ONLY these keys.                 */
  /* Leaves are the labels the page shows in "what we kept".             */
  /* ------------------------------------------------------------------ */
  var ALLOWED_FIELDS = {
    os: { name: 'Windows', build: 'Windows build number', bits: 'Windows bits (32 or 64)' },
    cpu: { name: 'Processor', threads: 'Processor threads', ghz: 'Processor speed (GHz)' },
    ramMb: 'Memory (MB)',
    firmware: 'Start mode (UEFI or old BIOS)',
    systemMaker: 'PC maker (a model name, shown for information)',
    systemModel: 'PC model (a model name, shown for information)',
    directx: 'DirectX version',
    gpus: [{
      name: 'Graphics card',
      vendorName: 'Graphics maker',
      vendorId: 'Graphics maker ID',
      deviceId: 'Graphics chip ID',
      chip: 'Chip type',
      dedicatedMb: 'Graphics memory of its own (MB)',
      sharedMb: 'Shared memory (MB)',
      displayMb: 'Total graphics memory (MB)',
      driverVersion: 'Driver version',
      driverDate: 'Driver date',
      driverModel: 'Driver model',
      integrated: 'Built into the processor',
      mode: { w: 'Screen width', h: 'Screen height', hz: 'Screen Hz', bits: 'Colour bits' },
      monitorOutput: 'Screen connection type'
    }]
  };

  /** Walks a profile and lists every key that is not in the allow-list (empty list = fine). */
  function checkAllowed(value, schema, path) {
    schema = schema === undefined ? ALLOWED_FIELDS : schema;
    path = path || 'profile';
    var bad = [];
    if (value === null || value === undefined) return bad;
    if (Array.isArray(schema)) {
      if (!Array.isArray(value)) return [path + ' should be a list'];
      value.forEach(function (v, i) { bad = bad.concat(checkAllowed(v, schema[0], path + '[' + i + ']')); });
      return bad;
    }
    if (typeof schema === 'string') {
      if (typeof value === 'object') bad.push(path + ' should be a single value');
      return bad;
    }
    if (typeof value !== 'object' || Array.isArray(value)) return [path + ' should be an object'];
    Object.keys(value).forEach(function (k) {
      if (!Object.prototype.hasOwnProperty.call(schema, k)) bad.push(path + '.' + k + ' is not allowed');
      else bad = bad.concat(checkAllowed(value[k], schema[k], path + '.' + k));
    });
    return bad;
  }

  /* ------------------------------------------------------------------ */
  /* Reading bytes                                                       */
  /* ------------------------------------------------------------------ */
  var CP1252_HIGH = [0x20AC, 0x81, 0x201A, 0x0192, 0x201E, 0x2026, 0x2020, 0x2021, 0x02C6, 0x2030, 0x0160, 0x2039, 0x0152, 0x8D, 0x017D, 0x8F,
    0x90, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2013, 0x2014, 0x02DC, 0x2122, 0x0161, 0x203A, 0x0153, 0x9D, 0x017E, 0x0178];

  function TextBuilder() {
    var parts = [], buf = [];
    return {
      unit: function (u) { buf.push(u); if (buf.length >= 8192) { parts.push(String.fromCharCode.apply(null, buf)); buf = []; } },
      cp: function (c) {
        if (c > 0xFFFF) { c -= 0x10000; this.unit(0xD800 + (c >> 10)); this.unit(0xDC00 + (c & 0x3FF)); } else this.unit(c);
      },
      done: function () { if (buf.length) parts.push(String.fromCharCode.apply(null, buf)); buf = []; return parts.join(''); }
    };
  }

  function decodeUtf16(b, start, bigEndian) {
    var t = TextBuilder();
    var end = b.length - ((b.length - start) % 2);
    for (var i = start; i < end; i += 2) t.unit(bigEndian ? (b[i] << 8) | b[i + 1] : (b[i + 1] << 8) | b[i]);
    return t.done();
  }

  /** Strict UTF-8. Returns null when the bytes are not valid UTF-8. */
  function decodeUtf8Strict(b, start) {
    var t = TextBuilder();
    for (var i = start; i < b.length;) {
      var c = b[i], n, cp;
      if (c < 0x80) { cp = c; n = 1; }
      else if (c >= 0xC2 && c <= 0xDF) { n = 2; cp = c & 0x1F; }
      else if (c >= 0xE0 && c <= 0xEF) { n = 3; cp = c & 0x0F; }
      else if (c >= 0xF0 && c <= 0xF4) { n = 4; cp = c & 0x07; }
      else return null;
      if (i + n > b.length) return null;
      for (var k = 1; k < n; k++) {
        var d = b[i + k];
        if ((d & 0xC0) !== 0x80) return null;
        cp = (cp << 6) | (d & 0x3F);
      }
      if (n === 3 && (cp < 0x800 || (cp >= 0xD800 && cp <= 0xDFFF))) return null;
      if (n === 4 && (cp < 0x10000 || cp > 0x10FFFF)) return null;
      t.cp(cp);
      i += n;
    }
    return t.done();
  }

  function decodeCp1252(b) {
    var t = TextBuilder();
    for (var i = 0; i < b.length; i++) {
      var c = b[i];
      t.unit(c >= 0x80 && c <= 0x9F ? CP1252_HIGH[c - 0x80] : c);
    }
    return t.done();
  }

  function startsWithBytes(b, sig) {
    if (b.length < sig.length) return false;
    for (var i = 0; i < sig.length; i++) if (b[i] !== sig[i]) return false;
    return true;
  }

  var BINARY_SIGNATURES = [
    [0x89, 0x50, 0x4E, 0x47], [0xFF, 0xD8, 0xFF], [0x47, 0x49, 0x46, 0x38], [0x50, 0x4B, 0x03, 0x04],
    [0x25, 0x50, 0x44, 0x46], [0x52, 0x49, 0x46, 0x46], [0x4D, 0x5A], [0x7F, 0x45, 0x4C, 0x46], [0x1F, 0x8B]
  ];

  function guessUtf16WithoutBom(b) {
    var n = Math.min(b.length - (b.length % 2), 4000);
    if (n < 8) return null;
    var zeroEven = 0, zeroOdd = 0, pairs = n / 2;
    for (var i = 0; i < n; i += 2) { if (b[i] === 0) zeroEven++; if (b[i + 1] === 0) zeroOdd++; }
    if (zeroOdd / pairs > 0.3 && zeroEven / pairs < 0.05) return 'utf-16le';
    if (zeroEven / pairs > 0.3 && zeroOdd / pairs < 0.05) return 'utf-16be';
    return null;
  }

  function looksLikeText(s) {
    var n = Math.min(s.length, 4000), bad = 0;
    if (n === 0) return true;
    for (var i = 0; i < n; i++) {
      var c = s.charCodeAt(i);
      if ((c < 32 && c !== 9 && c !== 10 && c !== 13 && c !== 12) || c === 0xFFFD) bad++;
    }
    return bad / n < 0.02;
  }

  function failure(error, message) { return { text: '', encoding: null, error: error, message: message }; }

  /** bytes (Uint8Array) -> {text, encoding}. On a problem: {text:'', encoding:null, error, message}. */
  function decodeBytes(bytes) {
    if (!bytes || !bytes.length) return failure('empty', 'That file is empty. In dxdiag, click \'Save All Information\' and choose the .txt file it makes.');
    if (bytes.length > MAX_BYTES) return failure('too-big', 'That file is too big to be a dxdiag file (over 6 MB). In dxdiag, click \'Save All Information\' and choose the .txt file it makes.');
    for (var s = 0; s < BINARY_SIGNATURES.length; s++) if (startsWithBytes(bytes, BINARY_SIGNATURES[s])) return failure('not-text', NOT_DXDIAG_MSG);
    var text = null, enc = null;
    if (bytes[0] === 0xFF && bytes[1] === 0xFE) { text = decodeUtf16(bytes, 2, false); enc = 'utf-16le'; }
    else if (bytes[0] === 0xFE && bytes[1] === 0xFF) { text = decodeUtf16(bytes, 2, true); enc = 'utf-16be'; }
    else if (bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
      text = decodeUtf8Strict(bytes, 3);
      enc = 'utf-8';
      if (text === null) { text = decodeCp1252(bytes.subarray(3)); enc = 'windows-1252'; }
    } else {
      var g = guessUtf16WithoutBom(bytes);
      if (g) { text = decodeUtf16(bytes, 0, g === 'utf-16be'); enc = g; }
      else {
        text = decodeUtf8Strict(bytes, 0);
        enc = 'utf-8';
        if (text === null) { text = decodeCp1252(bytes); enc = 'windows-1252'; }
      }
    }
    if (!looksLikeText(text)) return failure('not-text', NOT_DXDIAG_MSG);
    text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    return { text: text, encoding: enc };
  }

  /* ------------------------------------------------------------------ */
  /* Label tables. English first, then de, fr, es.                       */
  /* Written from memory of Windows' dxdiag output; NOT verified against */
  /* real files in every language. The value-pattern fallback below      */
  /* covers whatever these miss. Matching ignores case and accents.      */
  /* ------------------------------------------------------------------ */
  var LABELS = {
    en: {
      title: { system: ['System Information'], display: ['Display Devices', 'Display'] },
      sys: {
        os: ['Operating System'], cpu: ['Processor'], mem: ['Memory'], maker: ['System Manufacturer'], model: ['System Model'],
        bios: ['BIOS', 'BIOS Mode'], directx: ['DirectX Version'], machine: ['Machine name']
      },
      dsp: {
        card: ['Card name'], maker: ['Manufacturer'], chip: ['Chip type'], displayMem: ['Display Memory'], dedicated: ['Dedicated Memory'],
        shared: ['Shared Memory'], mode: ['Current Mode'], driverVersion: ['Driver Version'], driverDate: ['Driver Date/Size'],
        driverModel: ['Driver Model'], vendorId: ['Vendor ID'], deviceId: ['Device ID'], hybrid: ['Hybrid Graphics GPU'],
        output: ['Output Type', 'Monitor Output']
      }
    },
    de: {
      title: { system: ['Systeminformationen'], display: ['Anzeigegeräte', 'Anzeige', 'Grafikgeräte'] },
      sys: {
        os: ['Betriebssystem'], cpu: ['Prozessor'], mem: ['Arbeitsspeicher', 'Speicher'], maker: ['Systemhersteller'], model: ['Systemmodell'],
        bios: ['BIOS', 'BIOS-Modus'], directx: ['DirectX-Version'], machine: ['Computername', 'Computer-Name']
      },
      dsp: {
        card: ['Kartenname'], maker: ['Hersteller'], chip: ['Chiptyp'], displayMem: ['Anzeigespeicher', 'Grafikspeicher'],
        dedicated: ['Dedizierter Speicher', 'Dedicated Memory'], shared: ['Gemeinsamer Speicher', 'Gemeinsam genutzter Speicher'],
        mode: ['Aktueller Modus'], driverVersion: ['Treiberversion'], driverDate: ['Treiberdatum/-größe', 'Treiberdatum'],
        driverModel: ['Treibermodell'], vendorId: ['Hersteller-ID', 'Anbieter-ID'], deviceId: ['Geräte-ID'],
        hybrid: ['Hybridgrafik-GPU', 'Hybrid-Grafik-GPU', 'GPU für Hybridgrafiken'], output: ['Ausgabetyp']
      }
    },
    fr: {
      title: { system: ['Informations système'], display: ["Périphériques d'affichage", 'Affichage'] },
      sys: {
        os: ["Système d'exploitation"], cpu: ['Processeur'], mem: ['Mémoire'], maker: ['Fabricant du système'], model: ['Modèle du système'],
        bios: ['BIOS', 'Mode BIOS'], directx: ['Version de DirectX'], machine: ["Nom de l'ordinateur", 'Nom de la machine']
      },
      dsp: {
        card: ['Nom de la carte'], maker: ['Fabricant'], chip: ['Type de puce'], displayMem: ["Mémoire d'affichage"], dedicated: ['Mémoire dédiée'],
        shared: ['Mémoire partagée'], mode: ['Mode actuel'], driverVersion: ['Version du pilote'], driverDate: ['Date/taille du pilote', 'Date du pilote'],
        driverModel: ['Modèle de pilote', 'Modèle du pilote'], vendorId: ['ID du fournisseur', 'ID fabricant'],
        deviceId: ["ID de l'appareil", 'ID du périphérique', 'ID de périphérique'], hybrid: ['GPU graphique hybride', 'Processeur graphique hybride'],
        output: ['Type de sortie']
      }
    },
    es: {
      title: { system: ['Información del sistema'], display: ['Dispositivos de pantalla', 'Pantalla'] },
      sys: {
        os: ['Sistema operativo'], cpu: ['Procesador'], mem: ['Memoria'], maker: ['Fabricante del sistema'], model: ['Modelo del sistema'],
        bios: ['BIOS', 'Modo BIOS'], directx: ['Versión de DirectX'], machine: ['Nombre de equipo', 'Nombre del equipo']
      },
      dsp: {
        card: ['Nombre de tarjeta', 'Nombre de la tarjeta'], maker: ['Fabricante'], chip: ['Tipo de chip'], displayMem: ['Memoria de pantalla'],
        dedicated: ['Memoria dedicada'], shared: ['Memoria compartida'], mode: ['Modo actual'], driverVersion: ['Versión del controlador'],
        driverDate: ['Fecha del controlador/tamaño', 'Fecha del controlador'], driverModel: ['Modelo de controlador', 'Modelo del controlador'],
        vendorId: ['Id. de proveedor', 'ID de proveedor'], deviceId: ['Id. de dispositivo', 'ID de dispositivo'],
        hybrid: ['GPU de gráficos híbridos', 'GPU de gráficos híbrida'], output: ['Tipo de salida']
      }
    }
  };
  var LANG_ORDER = ['en', 'de', 'fr', 'es'];

  function norm(s) {
    return String(s).replace(/[‘’]/g, "'").replace(/ß/g, 'ss').normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/ /g, ' ').toLowerCase().replace(/\s+/g, ' ').replace(/\s*:\s*$/, '').trim();
  }

  // Pre-normalise all labels once.
  var TABLES = {};
  LANG_ORDER.forEach(function (lang) {
    var L = LABELS[lang], T = { title: {}, sys: {}, dsp: {} };
    ['title', 'sys', 'dsp'].forEach(function (g) {
      Object.keys(L[g]).forEach(function (f) { T[g][f] = L[g][f].map(norm); });
    });
    TABLES[lang] = T;
  });

  function labelHit(keyN, list) {
    for (var i = 0; i < list.length; i++) {
      var l = list[i];
      if (keyN === l || keyN.indexOf(l + ' ') === 0 || keyN.indexOf(l + '/') === 0 || keyN.indexOf(l + '(') === 0) return true;
    }
    return false;
  }

  /** Which field (in group 'sys' or 'dsp') is this label? English first, then the others. */
  function fieldOf(keyN, group) {
    for (var li = 0; li < LANG_ORDER.length; li++) {
      var t = TABLES[LANG_ORDER[li]][group];
      for (var f in t) if (Object.prototype.hasOwnProperty.call(t, f) && labelHit(keyN, t[f])) return f;
    }
    return null;
  }
  function titleKind(titleN) {
    for (var li = 0; li < LANG_ORDER.length; li++) {
      var t = TABLES[LANG_ORDER[li]].title;
      for (var f in t) if (t[f].indexOf(titleN) >= 0) return f;
    }
    return null;
  }
  function langScore(entries, titles) {
    var best = 'unknown', bestN = 1; // need at least 2 hits
    LANG_ORDER.forEach(function (lang) {
      var T = TABLES[lang], n = 0;
      entries.forEach(function (e) {
        for (var f in T.sys) if (labelHit(e.keyN, T.sys[f])) { n++; break; }
      });
      titles.forEach(function (tn) {
        for (var f in T.title) if (T.title[f].indexOf(tn) >= 0) { n++; break; }
      });
      if (n > bestN) { best = lang; bestN = n; }
    });
    return best;
  }

  /* ------------------------------------------------------------------ */
  /* Cleaning values                                                     */
  /* ------------------------------------------------------------------ */
  var RX_EMAIL = /[A-Za-z0-9._%+\-]+@[A-Za-z0-9\-]+(?:\.[A-Za-z0-9\-]+)+/;
  var RX_IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;
  var RX_GUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
  var RX_MAC = /\b[0-9a-f]{2}([:-])[0-9a-f]{2}(?:\1[0-9a-f]{2}){4}\b/i;

  function isUnsafe(s, allowDotted) {
    if (s.indexOf('\\') >= 0 || /[A-Za-z]:[\\\/]/.test(s)) return true;
    if (RX_EMAIL.test(s) || RX_GUID.test(s) || RX_MAC.test(s)) return true;
    if (!allowDotted && RX_IPV4.test(s)) return true;
    return false;
  }

  /** Fresh, trimmed, scrubbed copy of a string; null when empty, Unknown or unsafe. */
  function safe(v, allowDotted) {
    if (v === null || v === undefined) return null;
    var s = String(v).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s || /^(unknown|n\/a|none|not available|inconnu|desconocido|unbekannt)$/i.test(s)) return null;
    if (isUnsafe(s, allowDotted)) return null;
    if (s.length > 120) s = s.slice(0, 120).trim();
    return s;
  }

  function stripMarks(s) {
    return s.replace(/\((?:R|TM|r|tm)\)/g, '').replace(/[®™©]/g, '').replace(/\s+/g, ' ').trim();
  }

  /* ------------------------------------------------------------------ */
  /* dxdiag parsing                                                      */
  /* ------------------------------------------------------------------ */
  var RX_DASH = /^\s*-{6,}\s*$/;
  var RX_CPUS = /\((\d+)\s*CPUs?\)/i;
  var RX_RAM = /^\s*(\d+)\s*(?:MB|MiB|Mo)\s*(?:RAM)?\s*$/i;
  var RX_MODE = /(\d+)\s*x\s*(\d+)\s*\((\d+)\s*bit\)\s*\((\d+)\s*Hz\)/i;
  var RX_HEX4 = /^0x[0-9A-Fa-f]{4}$/;
  var RX_PCI = /VEN_([0-9A-Fa-f]{4})&DEV_([0-9A-Fa-f]{4})/;

  function splitSections(lines) {
    var secs = [], cur = { title: null, titleN: '', entries: [] }, structural = {};
    secs.push(cur);
    for (var i = 0; i < lines.length; i++) {
      if (RX_DASH.test(lines[i]) && i + 2 < lines.length && lines[i + 1].trim() && !RX_DASH.test(lines[i + 1]) && RX_DASH.test(lines[i + 2])) {
        cur = { title: lines[i + 1].trim(), titleN: norm(lines[i + 1]), entries: [] };
        secs.push(cur);
        structural[i] = structural[i + 1] = structural[i + 2] = true;
        i += 2;
        continue;
      }
      var m = /^\s*([^:\n]{1,80}?)\s*:\s*(.*?)\s*$/.exec(lines[i]);
      if (m && m[1].length > 1) cur.entries.push({ key: m[1], keyN: norm(m[1]), value: m[2], idx: i });
    }
    return { sections: secs, structural: structural };
  }

  function cleanCpuName(s) {
    s = stripMarks(s);
    s = s.replace(/\s*,?\s*~.*$/, '').replace(/\s+CPU\s*@.*$/i, '').replace(/\s*@\s*[\d.,]+\s*GHz.*$/i, '')
      .replace(/\s+\d+-Core Processor/i, '').replace(/\s+(?:Processor|CPU)\s*$/i, '').replace(/[\s,\-]+$/, '').replace(/\s+/g, ' ').trim();
    return s;
  }

  function parseCpu(value) {
    var t = RX_CPUS.exec(value);
    var g = /~\s*(\d+(?:[.,]\d+)?)\s*(GHz|MHz)/i.exec(value);
    var ghz = null;
    if (g) {
      ghz = parseFloat(g[1].replace(',', '.'));
      if (/mhz/i.test(g[2])) ghz = ghz / 1000;
      ghz = Math.round(ghz * 100) / 100;
      if (!(ghz > 0 && ghz < 20)) ghz = null;
    }
    return { name: safe(cleanCpuName(t ? value.slice(0, t.index) : value)), threads: t ? parseInt(t[1], 10) : null, ghz: ghz };
  }

  function parseOs(value) {
    var bits = /(\d+)[\s-]*bits?/i.exec(value);
    var cut = bits ? bits.index : value.search(/\(/);
    var name = cut > 0 ? value.slice(0, cut) : value;
    name = name.replace(/\s+(?:de|von|en|of)\s*$/i, '');
    var b = /(?:build|compilaci[oó]n|version|versi[oó]n)\s*(\d{4,6})/i.exec(value) || /\d+\.\d+\s*,\s*[^\d)]*?(\d{4,6})\s*\)/.exec(value);
    var nb = bits ? parseInt(bits[1], 10) : null;
    return { name: safe(stripMarks(name)), build: b ? b[1] : null, bits: nb === 32 || nb === 64 ? nb : null };
  }

  function firmwareOf(value) {
    if (/uefi/i.test(value)) return 'uefi';
    if (/(?:type|typ|tipo)\s*:\s*(?:bios|legacy)|legacy|default system bios/i.test(value)) return 'legacy';
    return null;
  }

  function mbOf(value) {
    var m = /(\d+)\s*(?:MB|MiB|Mo)\b/i.exec(value || '');
    return m ? parseInt(m[1], 10) : null;
  }

  function vendorFromId(id) {
    var v = String(id || '').replace(/^0x/i, '').toUpperCase();
    if (v === '8086') return 'Intel';
    if (v === '10DE') return 'NVIDIA';
    if (v === '1002' || v === '1022') return 'AMD';
    if (v === '106B') return 'Apple';
    if (v === '5143') return 'Qualcomm';
    return null;
  }
  function vendorFromText(t) {
    t = String(t || '');
    if (/nvidia|geforce|quadro|\brtx\b|\bgtx\b/i.test(t)) return 'NVIDIA';
    if (/\bamd\b|radeon|advanced micro|\bati\b/i.test(t)) return 'AMD';
    if (/intel|\buhd\b|iris|\barc\b/i.test(t)) return 'Intel';
    if (/apple/i.test(t)) return 'Apple';
    if (/qualcomm|adreno/i.test(t)) return 'Qualcomm';
    if (/microsoft/i.test(t)) return 'Microsoft';
    if (/vmware/i.test(t)) return 'VMware';
    return null;
  }

  /** true = built into the processor, false = separate card, null = can't tell. */
  function classifyIntegrated(name, vendor, dedicatedMb) {
    var n = stripMarks(String(name || ''));
    if (/\barc\b.*\b[AB]\d{3}M?\b/i.test(n) && /intel|arc/i.test(n)) return false;
    if (/geforce|\brtx\b|\bgtx\b|quadro|nvidia/i.test(n) || vendor === 'NVIDIA') return false;
    if (/radeon\s+(?:rx|pro|r[579]|hd)\b/i.test(n)) return false;
    if (/intel/i.test(n) && /\b(?:uhd|hd|iris|xe)\b|graphics|\barc\b\s*\d{3}[tv]?\b/i.test(n)) return true;
    if (/\barc\b\s*\d{3}[tv]?\b|\barc\b.*graphics/i.test(n)) return true;
    if (/radeon\s*graphics|radeon\s*\d{3}m\b|\bvega\b/i.test(n)) return true;
    if (dedicatedMb !== null && dedicatedMb !== undefined) return dedicatedMb > 512 ? false : true;
    return null;
  }

  function hybridValue(v) {
    if (/integrated|integriert|intégr|integrad/i.test(v)) return true;
    if (/discrete|dediziert|discret|dedicad|dédi/i.test(v)) return false;
    return null;
  }

  function buildGpu(block, used) {
    var f = {}, firstVal = {};
    var keyIdx = {};
    block.forEach(function (e, i) {
      var fld = fieldOf(e.keyN, 'dsp');
      if (fld && !(fld in f) && safe(e.value, true) !== null) { f[fld] = e.value; keyIdx[fld] = e.idx; }
      if (i === 0) firstVal = e;
    });
    if (!('card' in f) && firstVal && firstVal.value && safe(firstVal.value) !== null) { f.card = firstVal.value; keyIdx.card = firstVal.idx; }
    // Language-independent fallbacks
    var vendorId = f.vendorId ? f.vendorId : null, deviceId = f.deviceId ? f.deviceId : null;
    if (!vendorId || !deviceId) {
      for (var i = 0; i < block.length; i++) {
        var pm = RX_PCI.exec(block[i].value);
        if (pm) { vendorId = vendorId || '0x' + pm[1]; deviceId = deviceId || '0x' + pm[2]; break; }
      }
    }
    if (!vendorId || !deviceId) {
      var hex = block.filter(function (e) { return RX_HEX4.test(e.value.trim()); });
      if (!vendorId && hex[0]) { vendorId = hex[0].value.trim(); keyIdx.vendorId = hex[0].idx; }
      if (!deviceId && hex[1]) { deviceId = hex[1].value.trim(); keyIdx.deviceId = hex[1].idx; }
    }
    var modeText = f.mode && RX_MODE.test(f.mode) ? f.mode : null;
    if (!modeText) {
      for (var j = 0; j < block.length; j++) if (RX_MODE.test(block[j].value)) { modeText = block[j].value; keyIdx.mode = block[j].idx; break; }
    }
    var mm = modeText ? RX_MODE.exec(modeText) : null;
    var vid = RX_HEX4.test(String(vendorId || '').trim()) ? '0x' + String(vendorId).trim().slice(2).toUpperCase() : null;
    var did = RX_HEX4.test(String(deviceId || '').trim()) ? '0x' + String(deviceId).trim().slice(2).toUpperCase() : null;
    var name = f.card ? safe(stripMarks(f.card)) : null;
    var chip = f.chip ? safe(stripMarks(f.chip)) : null;
    var dedicated = f.dedicated ? mbOf(f.dedicated) : null;
    var vendorName = vendorFromId(vid) || vendorFromText(f.maker) || vendorFromText(name) || safe(stripMarks(f.maker || ''));
    var integrated = f.hybrid ? hybridValue(f.hybrid) : null;
    if (integrated === null) integrated = classifyIntegrated(name, vendorName, dedicated);
    var dv = f.driverVersion ? safe(f.driverVersion, true) : null;
    if (dv && !/^\d+(?:\.\d+){1,4}$/.test(dv)) dv = null;
    var dd = f.driverDate ? safe(String(f.driverDate).split(',')[0].replace(/\s+\d{1,2}:\d{2}.*$/, '')) : null;
    var gpu = {
      name: name,
      vendorName: safe(vendorName),
      vendorId: vid,
      deviceId: did,
      chip: chip,
      dedicatedMb: dedicated,
      sharedMb: f.shared ? mbOf(f.shared) : null,
      displayMb: f.displayMem ? mbOf(f.displayMem) : null,
      driverVersion: dv,
      driverDate: dd,
      driverModel: f.driverModel ? safe(f.driverModel) : null,
      integrated: integrated,
      mode: mm ? { w: +mm[1], h: +mm[2], hz: +mm[4], bits: +mm[3] } : null,
      monitorOutput: f.output ? safe(f.output) : null
    };
    ['name', 'vendorId', 'deviceId', 'chip', 'dedicated', 'shared', 'displayMem', 'driverVersion', 'driverDate', 'driverModel', 'mode', 'output'].forEach(function (k) {
      if (keyIdx[k] !== undefined) used[keyIdx[k]] = true;
    });
    return gpu;
  }

  function parseDxdiag(text) {
    var notDx = { ok: false, reason: 'not-dxdiag', message: NOT_DXDIAG_MSG };
    if (typeof text !== 'string' || !text.trim()) return notDx;
    text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var sp = splitSections(lines), secs = sp.sections;
    var titled = secs.filter(function (s) { return s.title !== null; });
    var allEntries = [];
    titled.forEach(function (s) { allEntries = allEntries.concat(s.entries); });
    var shaped = titled.length >= 3 && allEntries.some(function (e) { return RX_CPUS.test(e.value) || RX_RAM.test(e.value); });
    if (!shaped) return notDx;

    var used = {};
    // System section: by title, else the first titled one.
    var sys = titled.filter(function (s) { return titleKind(s.titleN) === 'system'; })[0] || titled[0];
    // Display sections: by title, else any other section with a hex vendor id and a mode line.
    var displays = titled.filter(function (s) { return s !== sys && titleKind(s.titleN) === 'display'; });
    if (!displays.length) {
      displays = titled.filter(function (s) {
        return s !== sys && s.entries.some(function (e) { return RX_HEX4.test(e.value.trim()); }) && s.entries.some(function (e) { return RX_MODE.test(e.value); });
      });
    }
    var language = langScore(sys.entries, titled.map(function (s) { return s.titleN; }));

    var byField = {};
    sys.entries.forEach(function (e) {
      var f = fieldOf(e.keyN, 'sys');
      if (f && !(f in byField)) byField[f] = e;
    });

    // Machine name is read only to make sure it never ends up in a kept value.
    var machineName = byField.machine ? norm(byField.machine.value) : '';
    function notMachine(v) { return v && !(machineName && norm(v).indexOf(machineName) >= 0) ? v : null; }

    // CPU
    var cpu = { name: null, threads: null, ghz: null };
    var cpuEntry = byField.cpu && RX_CPUS.test(byField.cpu.value) ? byField.cpu : sys.entries.filter(function (e) { return RX_CPUS.test(e.value); })[0] || byField.cpu;
    if (cpuEntry) { cpu = parseCpu(cpuEntry.value); if (cpu.name || cpu.threads) used[cpuEntry.idx] = true; }
    // RAM: first memory-like value in the system section
    var ramMb = null;
    var ramEntry = byField.mem && RX_RAM.test(byField.mem.value) ? byField.mem : sys.entries.filter(function (e) { return RX_RAM.test(e.value); })[0];
    if (ramEntry) { ramMb = parseInt(RX_RAM.exec(ramEntry.value)[1], 10); used[ramEntry.idx] = true; }
    // OS
    var os = { name: null, build: null, bits: null };
    if (byField.os) { os = parseOs(byField.os.value); used[byField.os.idx] = true; }
    // Firmware
    var firmware = 'unknown';
    var fwEntries = sys.entries.filter(function (e) { return fieldOf(e.keyN, 'sys') === 'bios'; });
    if (!fwEntries.length) fwEntries = sys.entries;
    for (var i = 0; i < fwEntries.length; i++) {
      var fw = firmwareOf(fwEntries[i].value);
      if (fw && (fwEntries !== sys.entries || /(?:type|typ|tipo)\s*:/i.test(fwEntries[i].value))) { firmware = fw; used[fwEntries[i].idx] = true; break; }
    }
    var maker = byField.maker ? notMachine(safe(stripMarks(byField.maker.value))) : null;
    var model = byField.model ? notMachine(safe(stripMarks(byField.model.value))) : null;
    var directx = byField.directx ? safe(byField.directx.value) : null;
    [['maker', maker], ['model', model], ['directx', directx]].forEach(function (p) { if (p[1] && byField[p[0]]) used[byField[p[0]].idx] = true; });

    // GPUs
    var blocks = [];
    displays.forEach(function (s) {
      if (!s.entries.length) return;
      var first = s.entries[0].keyN, cur = null;
      s.entries.forEach(function (e) {
        if (e.keyN === first || !cur) { cur = []; blocks.push(cur); }
        cur.push(e);
      });
    });
    var gpus = [];
    blocks.slice(0, MAX_GPUS).forEach(function (b) {
      var g = buildGpu(b, used);
      if (g.name || g.vendorId || g.mode) gpus.push(g);
    });

    if (!cpu.threads && !cpu.name || ramMb === null || !gpus.length) {
      var known = language !== 'unknown';
      var msg = known
        ? "We read this dxdiag file, but it is missing the " + (!cpu.name && !cpu.threads ? 'processor' : ramMb === null ? 'memory' : 'graphics card') + " details we need, so we can't rate it. Please run dxdiag again and save all information."
        : UNREADABLE_LANGUAGE_MSG;
      return { ok: false, reason: 'no-hardware', message: msg };
    }

    var dropped = 0;
    for (var li = 0; li < lines.length; li++) if (lines[li].trim() && !sp.structural[li] && !used[li]) dropped++;

    var profile = {
      os: os,
      cpu: cpu,
      ramMb: ramMb,
      firmware: firmware,
      systemMaker: maker,
      systemModel: model,
      directx: directx,
      gpus: gpus
    };
    return { ok: true, profile: profile, language: language, dropped: { lines: dropped } };
  }

  /* ------------------------------------------------------------------ */
  /* Level 1: what a browser tells us                                    */
  /* ------------------------------------------------------------------ */
  var GENERIC_RENDERERS = /^(?:|mozilla|webkit|webkit webgl|webgl|google inc\.?|google|chromium|angle|unknown|undefined|null|not available)$/i;

  function hexIdOf(s) {
    var m = /\(0x0*([0-9A-Fa-f]{1,8})\)/.exec(s);
    if (!m) return null;
    var v = m[1].toUpperCase();
    while (v.length < 4) v = '0' + v;
    return v;
  }

  function parseRenderer(renderer, vendor) {
    var out = { vendorName: null, name: null, deviceId: null, integrated: null, hidden: false, software: false, apple: false };
    var r = String(renderer === undefined || renderer === null ? '' : renderer).trim();
    var v = String(vendor === undefined || vendor === null ? '' : vendor).trim();
    var vendorPart = '';
    if (GENERIC_RENDERERS.test(r)) { out.hidden = true; return out; }
    if (/^angle\s*\(/i.test(r) && /\)\s*$/.test(r)) {
      var inner = r.replace(/^angle\s*\(/i, '').replace(/\)\s*$/, '');
      var comma = inner.indexOf(', ');
      var rest = inner;
      if (comma > 0) { vendorPart = inner.slice(0, comma); rest = inner.slice(comma + 2); }
      var d3 = rest.search(/\s+Direct3D/i);
      if (d3 >= 0) rest = rest.slice(0, d3);
      else if (rest.indexOf(', ') >= 0) rest = rest.slice(0, rest.lastIndexOf(', '));
      out.deviceId = hexIdOf(rest);
      r = rest.replace(/\s*\(0x[0-9A-Fa-f]+\)\s*/g, ' ').replace(/^ANGLE Metal Renderer:\s*/i, '').trim();
    } else {
      r = r.split('/')[0].trim(); // Firefox: "NVIDIA GeForce RTX 3060/PCIe/SSE2"
      out.deviceId = hexIdOf(r);
      r = r.replace(/\s*\(0x[0-9A-Fa-f]+\)\s*/g, ' ').trim();
    }
    r = r.replace(/^Mesa\s+(?=Intel|AMD|NVIDIA|Radeon)/i, '').replace(/\s*\([A-Z]{2,5}\d?\s*GT\d\)\s*$/, '');
    r = stripMarks(r);
    out.name = r;
    var low = r.toLowerCase();
    if (/swiftshader|llvmpipe|softpipe|microsoft basic render|software rasteri|\bsoftware\b|^mesa$/.test(low) || /swiftshader/i.test(vendorPart)) {
      out.software = true; return out;
    }
    if (GENERIC_RENDERERS.test(r)) { out.hidden = true; out.name = null; return out; }
    if (/^apple\b/i.test(r) || /^apple$/i.test(vendorPart)) {
      out.apple = true; out.vendorName = 'Apple'; out.integrated = true; return out;
    }
    out.vendorName = vendorFromText(r) || vendorFromText(vendorPart) || vendorFromText(v) || safe(stripMarks(vendorPart));
    out.integrated = classifyIntegrated(r, out.vendorName, null);
    return out;
  }

  /** raw browser values -> the guess that rate() takes at level 1 */
  function guessFromBrowser(raw) {
    raw = raw || {};
    var threads = typeof raw.threads === 'number' && raw.threads > 0 ? Math.floor(raw.threads) : null;
    var mem = typeof raw.deviceMemory === 'number' && raw.deviceMemory > 0 ? raw.deviceMemory : null;
    var screen = null;
    if (raw.screenW > 0 && raw.screenH > 0) {
      var dpr = raw.dpr > 0 ? raw.dpr : 1;
      screen = { w: Math.round(raw.screenW * dpr), h: Math.round(raw.screenH * dpr) };
    }
    return { gpu: parseRenderer(raw.renderer, raw.vendor), threads: threads, deviceMemoryGb: mem, screen: screen };
  }

  /* ------------------------------------------------------------------ */
  /* Rating                                                              */
  /* ------------------------------------------------------------------ */
  function fill(str, vars) {
    return String(str).replace(/%([A-Za-z0-9]+)%/g, function (all, k) {
      if (vars && Object.prototype.hasOwnProperty.call(vars, k)) return vars[k];
      return all;
    });
  }
  function fillAll(arr, ratings, vars) {
    var merged = {};
    Object.keys(ratings.text).forEach(function (k) { if (typeof ratings.text[k] === 'string') merged[k] = ratings.text[k]; });
    Object.keys(vars || {}).forEach(function (k) { merged[k] = vars[k]; });
    return [].concat(arr).map(function (s) { return fill(s, merged); });
  }
  function lc(s) { return String(s || '').toLowerCase(); }
  function stripId(id) { return String(id || '').replace(/^0x0*/i, '').toUpperCase().replace(/^0+/, ''); }
  function sameId(a, b) { return a && b && stripId(a) === stripId(b); }
  function normCpu(s) { return lc(stripMarks(String(s || ''))).replace(/\s+/g, ' '); }

  function gbText(gb, capped) { return capped && gb >= 8 ? '8 GB or more' : gb < 1 ? 'less than 1 GB' : gb + ' GB'; }
  function modeText(m) { return m.w + ' x ' + m.h + (m.hz ? ' at ' + m.hz + ' Hz' : ''); }
  function isVendor(g, v) { return g && lc(g.vendorName) === lc(v); }

  function oldNvidia(name) {
    return /geforce\s+(?:gt[sx]?\s+)?(?:[2-5]\d\d|[89]\d{3})\b/i.test(name || '');
  }

  function pickBest(gpus) {
    var rank = function (g) { return g.integrated === false ? 2 : g.integrated === null ? 1 : 0; };
    var best = null;
    gpus.forEach(function (g) {
      if (!best || rank(g) > rank(best) || (rank(g) === rank(best) && (g.dedicatedMb || 0) > (best.dedicatedMb || 0))) best = g;
    });
    return best;
  }

  function gpuLabel(g, ratings) {
    var kind = g.integrated === true ? ratings.text.builtIn : g.integrated === false ? ratings.text.separateCard : '';
    return (g.name || g.chip || 'Unknown graphics') + (kind ? ' (' + kind + ')' : '');
  }

  function findTested(m, ratings) {
    var list = ratings.tested || [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      var gpuHit = m.gpus.some(function (g) { return sameId(g.vendorId || (g.vendorName === 'Intel' ? '8086' : ''), t.gpuVendorId) && (t.gpuDeviceIds || []).some(function (d) { return sameId(g.deviceId, d); }); });
      if (!gpuHit) continue;
      if (m.level === 2) {
        if (m.cpuName && normCpu(m.cpuName).indexOf(normCpu(t.cpuMatch)) >= 0) return { entry: t, exact: true };
      } else if (m.threads === t.cpuThreads) {
        return { entry: t, exact: false };
      }
    }
    return null;
  }

  function findSimilar(m, ratings) {
    var s = ratings.similarTo;
    if (!s || m.level !== 2 || !m.cpuName) return false;
    try {
      return new RegExp(s.cpuRegex, 'i').test(stripMarks(m.cpuName)) && m.gpus.some(function (g) { return new RegExp(s.gpuRegex, 'i').test(stripMarks(g.name || '')); });
    } catch (e) { return false; }
  }

  function systemsById(ratings) {
    var by = {};
    ratings.systems.forEach(function (s) { by[s.id] = s; });
    return by;
  }

  function buildGames(cls, ratings, weak, testedNes) {
    var table = ratings.gamesByClass[cls] || ratings.gamesByClass.pc;
    var by = systemsById(ratings);
    var groups = { well: table.well.slice(), might: table.might.slice(), heavy: table.heavy.slice() };
    if (weak) {
      var heavier = function (id) { return by[id] && (by[id].weight === 'mid' || by[id].weight === 'heavy'); };
      var down = groups.well.filter(heavier);
      groups.well = groups.well.filter(function (id) { return !heavier(id); });
      var toHeavy = groups.might.filter(heavier);
      groups.might = groups.might.filter(function (id) { return !heavier(id); }).concat(down);
      groups.heavy = groups.heavy.concat(toHeavy);
    }
    var notes = table.notes || {};
    var out = { well: [], might: [], heavy: [], notes: [] };
    ['well', 'might', 'heavy'].forEach(function (k) {
      groups[k].forEach(function (id) {
        if (!by[id]) return;
        var tested = id === 'nes' && !!testedNes;
        out[k].push({ id: id, name: by[id].name, note: notes[id] || '', tested: tested, testedNote: tested ? testedNes.note : '' });
      });
    });
    return out;
  }

  function describeProfile(p) {
    var rows = [];
    function add(label, v) { if (v !== null && v !== undefined && v !== '') rows.push({ label: label, value: String(v) }); }
    if (!p) return rows;
    var osLabel = p.source === 'linux' ? 'Linux' : p.source === 'mac' ? 'System' : 'Windows';
    if (p.os) { add(osLabel, p.os.name); add('Windows build', p.os.build); add('Windows bits', p.os.bits); }
    if (p.cpu) { add('Processor', p.cpu.name); add('Processor threads', p.cpu.threads); add('Processor speed', p.cpu.ghz ? p.cpu.ghz + ' GHz' : null); }
    add('Memory', p.ramMb ? p.ramMb + ' MB (about ' + Math.round(p.ramMb / 1024) + ' GB)' : null);
    add('Start mode', p.firmware === 'uefi' ? 'UEFI' : p.firmware === 'legacy' ? 'Old BIOS' : p.firmware === 'unknown' ? 'Not shown in the file' : null);
    add('PC maker', p.systemMaker); add('PC model', p.systemModel); add('DirectX', p.directx);
    (p.gpus || []).forEach(function (g, i) {
      var n = 'Graphics ' + (i + 1) + ': ';
      add(n + 'card', g.name); add(n + 'maker', g.vendorName); add(n + 'maker ID', g.vendorId); add(n + 'chip ID', g.deviceId);
      add(n + 'chip type', g.chip);
      add(n + 'built into the processor', g.integrated === true ? 'yes' : g.integrated === false ? 'no' : null);
      add(n + 'own memory', g.dedicatedMb !== null ? g.dedicatedMb + ' MB' : null);
      add(n + 'shared memory', g.sharedMb !== null ? g.sharedMb + ' MB' : null);
      add(n + 'total memory', g.displayMb !== null ? g.displayMb + ' MB' : null);
      add(n + 'driver version', g.driverVersion); add(n + 'driver date', g.driverDate); add(n + 'driver model', g.driverModel);
      add(n + 'screen mode', g.mode ? g.mode.w + ' x ' + g.mode.h + ', ' + g.mode.bits + ' bit, ' + g.mode.hz + ' Hz' : null);
      add(n + 'screen connection', g.monitorOutput);
    });
    return rows;
  }

  function describeGuess(g, m) {
    var rows = [];
    if (g.gpu.hidden) rows.push({ label: 'Graphics chip', value: 'hidden by your browser' });
    else if (g.gpu.software) rows.push({ label: 'Graphics chip', value: 'not shown (browser draws in software)' });
    else rows.push({ label: 'Graphics chip', value: g.gpu.name || 'unknown' });
    if (g.threads) rows.push({ label: 'Processor threads', value: String(g.threads) });
    if (g.deviceMemoryGb) rows.push({ label: 'Memory (rough)', value: gbText(g.deviceMemoryGb, true) });
    if (g.screen) rows.push({ label: 'Screen', value: g.screen.w + ' x ' + g.screen.h });
    return rows;
  }

  function rate(input, ratings, opts) {
    opts = opts || {};
    var level = opts.level === 2 ? 2 : 1;
    var T = ratings.text;
    var all = function (key, vars) { return fillAll(T[key], ratings, vars); };
    var one = function (key, vars) { return all(key, vars)[0]; };
    var ignoreList = (ratings.rules.ignoreGpuNames || []).map(lc);
    var isIgnored = function (g) { var n = lc(g.name || g.chip); return ignoreList.some(function (x) { return n.indexOf(x) >= 0; }); };

    // ---- normalise both levels into one shape ----
    var m = { level: level, cpuName: null, threads: null, ramGb: null, firmware: 'unknown', gpus: [], arm: false, mac: false, vm: false,
      hidden: false, softwareL1: false, onlyBasic: false, screenText: null, screenIsBrowser: false, maker: null, model: null };
    var detected, warnings = [];
    if (level === 2) {
      var p = input;
      m.cpuName = p.cpu && p.cpu.name; m.threads = p.cpu && p.cpu.threads;
      m.ramGb = p.ramMb ? Math.round(p.ramMb / 1024) : null;
      m.firmware = p.firmware || 'unknown';
      m.maker = p.systemMaker; m.model = p.systemModel;
      var allGpus = p.gpus || [];
      var real = allGpus.filter(function (g) { return !isIgnored(g); });
      m.gpus = real;
      if (!real.length && allGpus.length) m.onlyBasic = true;
      var vmWords = (ratings.rules.vmNames || []).map(lc);
      var hay = [p.systemMaker, p.systemModel].concat(allGpus.map(function (g) { return g.name; })).map(lc).join(' | ');
      m.vm = vmWords.some(function (w) { return hay.indexOf(w) >= 0; }) || p.hypervisor === true;
      if (p.appleSilicon) m.mac = true;
      if (p.arch && /^(aarch64|arm)/i.test(p.arch)) m.arm = true;
      m.pi = p.pi === 'pi4' || p.pi === 'pi5' ? p.pi : null;
      m.estimateOnly = p.estimateOnly === true;
      m.arm = /snapdragon|qualcomm|oryon|\barm\b|arm64|microsoft sq/i.test((m.cpuName || '') + ' ' + ((p.os && p.os.name) || ''));
      var mg = pickBest(real) || allGpus[0];
      if (mg && mg.mode) { m.screenText = modeText(mg.mode); }
      else { var any = allGpus.filter(function (g) { return g.mode; })[0]; if (any) m.screenText = modeText(any.mode); }
      detected = describeProfile(p);
    } else {
      var g1 = input.gpu || { hidden: true };
      m.threads = input.threads; m.ramGb = input.deviceMemoryGb || null;
      if (g1.hidden) m.hidden = true;
      else if (g1.software) m.softwareL1 = true;
      else if (g1.apple) m.mac = true;
      else if (lc(g1.vendorName) === 'qualcomm' || /adreno|snapdragon/i.test(g1.name || '')) m.arm = true;
      else m.gpus = [{ name: g1.name, vendorName: g1.vendorName, vendorId: g1.vendorName === 'Intel' ? '0x8086' : null, deviceId: g1.deviceId ? '0x' + g1.deviceId : null, integrated: g1.integrated, dedicatedMb: null, mode: null }];
      if (input.screen) { m.screenText = input.screen.w + ' x ' + input.screen.h; m.screenIsBrowser = true; }
      detected = describeGuess(input, m);
    }
    var unsupported = (m.arm && !m.pi) || m.mac;
    var unknownGpu = level === 1 && (m.hidden || m.softwareL1);
    var weak = (m.threads !== null && m.threads !== undefined && m.threads <= ratings.rules.weakPc.maxThreads) ||
      (m.ramGb !== null && m.ramGb !== undefined && m.ramGb <= ratings.rules.weakPc.maxRamGb);
    var cls = m.pi ? m.pi : unsupported ? (m.mac ? 'mac' : 'arm') : m.vm ? 'vm' : unknownGpu ? 'unknown' : 'pc';

    // ---- tested / similar ----
    var found = unsupported || m.vm || m.pi || m.estimateOnly ? null : findTested(m, ratings);
    var testedEntry = found && found.exact && level === 2 ? found.entry : null;
    var similarEntry = null;
    if (!testedEntry && !unsupported && !m.vm) {
      if (level === 1 && found) similarEntry = found.entry;
      else if (level === 2 && findSimilar(m, ratings)) similarEntry = (ratings.tested || []).filter(function (t) { return t.id === ratings.similarTo.tested; })[0] || null;
    }
    var testedItems = testedEntry ? testedEntry.testedItems : [];
    var testedNotes = testedEntry ? testedEntry.testedNotes || {} : {};
    function labelFor(cardId) {
      if (level === 2 && testedEntry && testedItems.indexOf(cardId) >= 0) return { label: 'tested', labelText: T.testedLabel };
      if (similarEntry) return { label: 'estimated', labelText: fill(T.labelEstimatedSimilar, { name: similarEntry.name }) };
      return { label: 'estimated', labelText: T.estimatedLabel };
    }
    function card(id, status, lines, extra) {
      var l = labelFor(extra && extra.labelId || id);
      var c = { id: id, title: T.cards[id], label: l.label, labelText: l.labelText, status: status, lines: lines };
      return c;
    }

    // ---- GPUs ----
    var best = pickBest(m.gpus);
    var others = m.gpus.filter(function (g) { return g !== best; });
    var intelAny = m.gpus.filter(function (g) { return isVendor(g, 'Intel'); });
    var intelIgpu = m.gpus.filter(function (g) { return isVendor(g, 'Intel') && g.integrated !== false; })[0] || null;
    var hasIntel = intelAny.length > 0;

    // ---- description ----
    var description;
    if (testedEntry) description = testedEntry.description;
    else if (similarEntry && level === 2) description = ratings.similarTo.description;
    else if (level === 2) description = [m.cpuName, best ? 'with ' + (best.name || best.chip) : ''].filter(Boolean).join(' ');
    else description = best ? 'A PC with ' + best.name : '';
    var machine = {
      class: cls, tested: !!testedEntry, similar: !!similarEntry, testedId: testedEntry ? testedEntry.id : (similarEntry ? similarEntry.id : null),
      description: description || ''
    };

    // ---- cards ----
    var cards = [];

    // (1) overall
    var ov = [];
    if (level === 1 && unknownGpu) ov.push(m.softwareL1 ? one('softwareGpuL1') : one('hiddenGpu'));
    if (level === 1 && !unknownGpu) ov.push(one('onlyThreadsKnown'));
    if (m.arm) ov.push(one('armPc'), one('unsupportedImages'));
    if (m.mac) ov.push(one('macPc'));
    if (m.vm) ov.push(one('vmPc'));
    if (m.onlyBasic) { ov.push(one('onlyBasicGpu')); warnings.push(one('onlyBasicGpu')); }
    if (best) {
      ov.push(one('gpuUsed', { name: best.name || best.chip || 'unknown', kind: best.integrated === true ? ' (' + T.builtIn + ')' : best.integrated === false ? ' (' + T.separateCard + ')' : '' }));
      if (others.length) ov.push(one('alsoFound', { list: others.map(function (g) { return gpuLabel(g, ratings); }).join('; ') }));
    }
    if (testedEntry) ov.push(one('detailTested', { description: testedEntry.description }));
    else if (similarEntry) ov.push(one('detailSimilar'));
    else if (!unsupported && !unknownGpu) ov.push(one('detailGeneric'));
    if (m.ramGb !== null && m.ramGb !== undefined) ov.push('Memory: about ' + gbText(m.ramGb, level === 1) + '.');
    if (m.threads) ov.push('Processor threads: ' + m.threads + '.');
    if (weak && !unsupported) ov.push(ratings.rules.weakPc.text);

    var headline, ovStatus;
    if (m.mac) { headline = T.headlineApple || T.headlineNo; ovStatus = 'bad'; }
    else if (unsupported) { headline = T.headlineNo; ovStatus = 'bad'; }
    else if (unknownGpu) { headline = T.headlineUnknown; ovStatus = 'info'; }
    else if (m.vm || m.firmware === 'legacy' || weak || !hasIntel || m.onlyBasic) { headline = T.headlineMaybe; ovStatus = 'maybe'; }
    else { headline = T.headlineGood; ovStatus = 'good'; }
    cards.push(card('overall', ovStatus, ov));

    // (3) boot (kept in the brief's order below, built now)
    var boot = [];
    var bootStatus;
    if (m.arm) { boot.push(one('armPc'), one('unsupportedImages')); bootStatus = 'bad'; }
    else if (m.mac) { boot.push(one('macPc')); bootStatus = 'bad'; }
    else {
      if (level === 2 && !m.vm && !m.arm) boot.push(one('bootX64'));
      if (m.vm) { boot.push(one('vmPc')); bootStatus = 'maybe'; }
      if (level === 1 || m.firmware === 'unknown') { boot.push(one('bootUnknown')); bootStatus = bootStatus || 'info'; }
      else if (m.firmware === 'uefi') { boot.push(one('bootUefi')); bootStatus = bootStatus || 'good'; }
      else { boot.push(one('bootLegacy')); bootStatus = 'maybe'; }
    }

    // (2) drawing
    if (!unsupported) {
      var dr = [], drStatus;
      if (unknownGpu) { dr.push(m.softwareL1 ? one('softwareGpuL1') : one('hiddenGpu'), one('drawingUnknown')); drStatus = 'info'; }
      else if (m.vm) { dr.push(one('drawingVm')); drStatus = 'maybe'; }
      else if (m.onlyBasic || !best) { dr.push(one('drawingUnknown')); drStatus = 'info'; }
      else if (hasIntel) {
        var ic = intelIgpu || intelAny[0];
        if (best && !isVendor(best, 'Intel') && intelIgpu) dr.push((ic.name || 'Intel graphics') + ': ' + one('drawingIntelInstead', { vendor: best.vendorName || 'graphics' }));
        else dr.push((ic.name || 'Intel graphics') + ': ' + one('drawingIntel'));
        drStatus = 'good';
      } else {
        dr.push(one('drawingSoftware'), ratings.rules.softwareDrawing.text);
        drStatus = 'maybe';
      }
      if (testedEntry && testedNotes.drawing) dr.push('Tested: ' + testedNotes.drawing);
      cards.push(card('drawing', drStatus, dr));
    }

    cards.push(card('boot', bootStatus, boot));

    // (4) plex
    if (!unsupported) {
      var px = [one('plexNotInstalled')], pxStatus = 'info';
      if (m.vm) { px = px.concat(all('plexVm')); pxStatus = 'bad'; }
      else if (unknownGpu || m.onlyBasic || !m.gpus.length) { px.push("We can't see a graphics chip, so we can't say what video help the hardware has."); }
      else {
        var seen = {};
        var ordered = [best].concat(others);
        ordered.forEach(function (g) {
          var v = g.vendorName || '?';
          if (seen[v]) return;
          seen[v] = true;
          if (isVendor(g, 'Intel')) { px = px.concat(all('plexIntel')); pxStatus = 'good'; }
          else if (isVendor(g, 'NVIDIA')) { px = px.concat(all(oldNvidia(g.name) ? 'plexNvidiaOld' : 'plexNvidia')); if (pxStatus !== 'good') pxStatus = 'maybe'; }
          else if (isVendor(g, 'AMD')) { px = px.concat(all('plexAmd')); if (pxStatus !== 'good') pxStatus = 'maybe'; }
          else { px = px.concat(all('plexSoftware')); }
        });
        if (Object.keys(seen).length > 1 && seen.Intel) px.push(one('plexTwoChips'));
      }
      if (m.threads) px.push(m.threads >= 8 ? one('plexCpuStrong') : m.threads >= 4 ? one('plexCpuOk') : one('plexCpuWeak'));
      px.push(one('plexPassLine'));
      cards.push(card('plex', pxStatus, px));
    }

    // (5) retro
    var games = { well: [], might: [], heavy: [], notes: [] };
    if (!unsupported) {
      var gcls = m.pi ? m.pi : m.vm ? 'vm' : 'pc';
      var nes = testedEntry && testedItems.indexOf('retro:nes') >= 0 ? { note: testedNotes['retro:nes'] || '' } : null;
      games = buildGames(gcls, ratings, weak && !m.vm, nes);
      var rt = [one('retroToday')];
      if (m.vm) rt.push(one('retroVm'));
      else {
        if (unknownGpu) rt.push(one('retroUnknownGpu'));
        var tbl = ratings.gamesByClass.pc;
        if (tbl.listNote) { games.notes.push(tbl.listNote); rt.push(tbl.listNote); }
        if (weak) { games.notes.push(ratings.rules.weakPc.text); rt.push(ratings.rules.weakPc.text); }
        if (!hasIntel && !unknownGpu && !m.onlyBasic && m.gpus.length) { games.notes.push(ratings.rules.softwareDrawing.text); rt.push(ratings.rules.softwareDrawing.text); }
      }
      cards.push(card('retro', m.vm || weak || (!hasIntel && !unknownGpu) ? 'maybe' : unknownGpu ? 'info' : 'good', rt));
    }

    // (6) hdmi
    var hd = [];
    if (m.screenText) hd.push(one(m.screenIsBrowser ? 'screenBrowser' : 'screenLine', { mode: m.screenText }));
    hd.push(one('hdmiNote'), one('hdmi4k'));
    if (testedEntry && testedNotes.hdmi) hd.push('Tested: ' + testedNotes.hdmi);
    cards.push(card('hdmi', testedEntry ? 'good' : 'info', hd));

    // (7) later
    cards.push(card('later', 'later', [one('comingLater')]));

    // order as in the brief: overall, drawing, boot, plex, retro, hdmi, later
    var order = ['overall', 'drawing', 'boot', 'plex', 'retro', 'hdmi', 'later'];
    cards.sort(function (a, b) { return order.indexOf(a.id) - order.indexOf(b.id); });

    return {
      level: level,
      banner: level === 1 ? T.levelOneBanner : '',
      summary: { headline: headline, detail: description ? description + '.' : '', label: 'estimated', labelText: similarEntry ? fill(T.labelEstimatedSimilar, { name: similarEntry.name }) : T.estimatedLabel, status: ovStatus },
      machine: machine,
      cards: cards,
      games: games,
      detected: detected,
      warnings: warnings
    };
  }


  /* ------------------------------------------------------------------ */
  /* Couchbox profile files: Linux command output and Mac system_profiler */
  /* ------------------------------------------------------------------ */
  var PROFILE_MARKER = /^couchbox hardware profile 1\b/im;

  function newProfile() {
    return {
      os: { name: null, build: null, bits: null },
      cpu: { name: null, threads: null, ghz: null },
      ramMb: null, firmware: 'unknown', systemMaker: null, systemModel: null, directx: null, gpus: []
    };
  }
  function gpuSkeleton(vendorName, vendorId, deviceId, name) {
    return { name: name, vendorName: vendorName, vendorId: vendorId, deviceId: deviceId, chip: null, dedicatedMb: null, sharedMb: null, displayMb: null,
      driverVersion: null, driverDate: null, driverModel: null, integrated: null, mode: null, monitorOutput: null };
  }
  var VENDOR_LABEL = { '8086': 'Intel', '10DE': 'NVIDIA', '1002': 'AMD', '1022': 'AMD' };
  function vendorLabel(id) { return VENDOR_LABEL[String(id || '').replace(/^0x/i, '').toUpperCase()] || null; }

  function detectProfileKind(text) {
    if (typeof text !== 'string') return null;
    if (PROFILE_MARKER.test(text)) return 'linux';
    if (/^\s*Hardware:\s*$/m.test(text) && /Hardware Overview:/i.test(text)) return 'mac';
    return null;
  }

  /** Linux: the output of the Couchbox profile command (see the Linux steps on the page). */
  function parseLinuxProfile(text) {
    text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var p = newProfile();
    p.source = 'linux';
    var used = {}, section = '';
    var osName = null, osVer = null, arch = null, hypervisor = false, mode = null;
    var gpus = [];
    lines.forEach(function (raw, i) {
      var line = raw.trim();
      var sec = /^==\s*(.+?)\s*==$/.exec(line);
      if (sec) { section = sec[1].toLowerCase(); return; }
      if (!line || PROFILE_MARKER.test(line)) return;
      var kv = /^([A-Za-z][A-Za-z0-9 ()\/-]*?):\s*(.*)$/.exec(line);
      var key = kv ? kv[1].trim() : '', val = kv ? kv[2].trim() : '';
      if (/^architecture$/i.test(key) && !section) { arch = val; used[i] = true; return; }
      if (/^name$/i.test(key) && !section) { osName = val.replace(/^"|"$/g, ''); used[i] = true; return; }
      if (/^version$/i.test(key) && !section) { osVer = val.replace(/^"|"$/g, ''); used[i] = true; return; }
      if (/^board$/i.test(key) && !section) {
        if (/raspberry pi\s*5/i.test(val)) p.pi = 'pi5'; else if (/raspberry pi\s*4/i.test(val)) p.pi = 'pi4';
        used[i] = true; return;
      }
      if (/^firmware$/i.test(key) && !section) { p.firmware = /^uefi/i.test(val) ? 'uefi' : /^bios|^legacy/i.test(val) ? 'legacy' : 'unknown'; used[i] = true; return; }
      if (section === 'processor') {
        if (/^model name$/i.test(key)) { var keepT = p.cpu.threads; p.cpu = parseCpu(val); if (keepT) p.cpu.threads = keepT; used[i] = true; }
        else if (/^cpu\(s\)$/i.test(key) && /^\d+$/.test(val)) { p.cpu.threads = parseInt(val, 10); used[i] = true; }
        else if (/^hypervisor vendor$/i.test(key)) { hypervisor = true; used[i] = true; }
        return;
      }
      if (section === 'memory') {
        var mm = /^Mem:\s+(\d+)/.exec(line);
        if (mm) { p.ramMb = parseInt(mm[1], 10); used[i] = true; }
        return;
      }
      if (section === 'graphics') {
        // "PCI 0000:00:02.0: vendor=0x8086 device=0x7d51 class=0x030000"
        var gm = /vendor=(0x[0-9a-f]{4})\s+device=(0x[0-9a-f]{4})/i.exec(line);
        if (gm && gpus.length < MAX_GPUS) {
          var vid = gm[1].toUpperCase().replace('0X', '0x'), did = gm[2].toUpperCase().replace('0X', '0x');
          var vn = vendorLabel(vid);
          gpus.push(gpuSkeleton(vn, vid, did, (vn || 'Unknown') + ' graphics (' + vid.replace(/^0x/, '') + ':' + did.replace(/^0x/, '') + ')'));
          used[i] = true;
        }
        return;
      }
      if (section === 'display') {
        var dm = /^(\d{3,5})x(\d{3,5})/.exec(line);
        if (dm && !mode) { mode = { w: parseInt(dm[1], 10), h: parseInt(dm[2], 10), hz: null, bits: null }; used[i] = true; }
      }
    });
    p.gpus = gpus;
    if (mode && gpus.length) gpus[0].mode = mode;
    p.os.name = osName ? (osName + (osVer && osName.indexOf(osVer) < 0 ? ' ' + osVer : '')) : (osVer || null);
    p.arch = arch;
    if (arch && /^(aarch64|arm)/i.test(arch)) p.cpu.arch = 'arm';
    p.hypervisor = hypervisor;
    if (!p.cpu.threads && !p.cpu.name && p.ramMb === null) {
      return { ok: false, reason: 'no-hardware', message: 'This looks like a Couchbox profile file, but it has no processor or memory details. Please run the command again.' };
    }
    var dropped = 0;
    for (var li = 0; li < lines.length; li++) if (lines[li].trim() && !/^==/.test(lines[li].trim()) && !used[li]) dropped++;
    return { ok: true, profile: p, language: 'en', dropped: { lines: dropped } };
  }

  /** Mac: output of `system_profiler SPHardwareDataType SPDisplaysDataType`. English labels. */
  function parseMacProfile(text) {
    text = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
    var lines = text.split('\n');
    var p = newProfile();
    p.source = 'mac';
    var used = {}, section = '', chip = null, procName = null, cores = null, gpus = [], inDisplays = false;
    lines.forEach(function (raw, i) {
      var line = raw.trim();
      if (/^Hardware:$/i.test(line)) { section = 'hw'; return; }
      if (/^Graphics\/Displays:$/i.test(line)) { section = 'gfx'; return; }
      var kv = /^([A-Za-z][A-Za-z0-9 ()\/-]*?):\s*(.*)$/.exec(line);
      if (!kv) return;
      var key = kv[1].trim(), val = kv[2].trim();
      if (section === 'hw') {
        if (/^chip$/i.test(key)) { chip = val; used[i] = true; }
        else if (/^processor name$/i.test(key)) { procName = val; used[i] = true; }
        else if (/^total number of cores$/i.test(key)) { var c = /^(\d+)/.exec(val); if (c) cores = parseInt(c[1], 10); used[i] = true; }
        else if (/^memory$/i.test(key)) { var mm = /^([\d.]+)\s*(GB|MB)/i.exec(val); if (mm) p.ramMb = Math.round(parseFloat(mm[1]) * (/gb/i.test(mm[2]) ? 1024 : 1)); used[i] = true; }
        else if (/^model name$/i.test(key)) { p.systemModel = safe(val); used[i] = true; }
        // Serial Number, Hardware UUID, Provisioning UDID and everything else are dropped.
      } else if (section === 'gfx') {
        if (/^chipset model$/i.test(key)) {
          var vn = vendorFromText(val) || (/apple/i.test(val) ? 'Apple' : null);
          gpus.push(gpuSkeleton(vn, null, null, safe(stripMarks(val))));
          used[i] = true;
        } else if (/^resolution$/i.test(key)) {
          var rm = /(\d{3,5})\s*x\s*(\d{3,5})/.exec(val);
          if (rm && gpus.length && !gpus[gpus.length - 1].mode) { gpus[gpus.length - 1].mode = { w: parseInt(rm[1], 10), h: parseInt(rm[2], 10), hz: null, bits: null }; used[i] = true; }
        } else if (/^vram/i.test(key)) {
          var vm = /^([\d.]+)\s*(GB|MB)/i.exec(val);
          if (vm && gpus.length) { gpus[gpus.length - 1].dedicatedMb = Math.round(parseFloat(vm[1]) * (/gb/i.test(vm[2]) ? 1024 : 1)); used[i] = true; }
        }
      }
    });
    var apple = !!(chip && /apple/i.test(chip)) || (!procName && gpus.some(function (g) { return g.vendorName === 'Apple'; }));
    if (chip && !apple) procName = procName || chip; // newer Intel-Mac wording can use "Chip:"
    if (apple) { p.cpu.name = stripMarks(chip || 'Apple chip'); p.appleSilicon = true; }
    else if (procName) { p.cpu = parseCpu(procName); }
    if (cores && !p.cpu.threads) p.cpu.threads = cores; // cores, not threads; used only for the "weak PC" rule
    p.gpus = gpus.slice(0, MAX_GPUS);
    p.os.name = 'macOS';
    if (!p.cpu.name && !p.ramMb) return { ok: false, reason: 'no-hardware', message: 'This looks like a Mac report, but it has no processor or memory details. Please run the command again.' };
    var dropped = 0;
    for (var li = 0; li < lines.length; li++) if (lines[li].trim() && !/^(Hardware|Graphics\/Displays):$/i.test(lines[li].trim()) && !used[li]) dropped++;
    return { ok: true, profile: p, language: 'en', dropped: { lines: dropped } };
  }

  /** One entry point for any uploaded file: dxdiag, Linux profile, or Mac report. */
  function parseProfileFile(text) {
    var kind = detectProfileKind(text);
    if (kind === 'linux') { var r = parseLinuxProfile(text); r.kind = 'linux'; return r; }
    if (kind === 'mac') { var r2 = parseMacProfile(text); r2.kind = 'mac'; return r2; }
    var r3 = parseDxdiag(text);
    r3.kind = 'dxdiag';
    return r3;
  }

  return {
    MAX_BYTES: MAX_BYTES,
    ALLOWED_FIELDS: ALLOWED_FIELDS,
    LABELS: LABELS,
    checkAllowed: checkAllowed,
    decodeBytes: decodeBytes,
    parseDxdiag: parseDxdiag,
    parseProfileFile: parseProfileFile,
    parseLinuxProfile: parseLinuxProfile,
    parseMacProfile: parseMacProfile,
    detectProfileKind: detectProfileKind,
    parseRenderer: parseRenderer,
    guessFromBrowser: guessFromBrowser,
    describeProfile: describeProfile,
    rate: rate
  };
});
