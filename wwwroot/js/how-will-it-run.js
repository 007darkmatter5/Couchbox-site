/*
 * Couchbox "How will it run?" page: the DOM part.
 * You upload a dxdiag "Save All Information" text file; it is read in this browser tab only.
 * The only network request is a same-origin GET of /data/hardware-ratings.json.
 * Nothing you upload is sent, saved or logged: no requests with your data, no cookies, no browser storage.
 * Text from the file is only ever shown as plain text (never as HTML).
 */
(function () {
  'use strict';

  var C = window.CouchboxCheck;
  var ratings = null;
  var ratingsError = false;
  var ratingsWaiting = [];

  var resultBox = document.getElementById('result');
  var dropzone = document.getElementById('dropzone');
  var fileInput = document.getElementById('dxfile');
  var resetButton = document.getElementById('reset-check');
  if (!C || !resultBox || !dropzone || !fileInput) return;

  /* ---------- small DOM helpers (textContent only) ---------- */
  function el(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  function whenRatings(fn) {
    if (ratings || ratingsError) fn(); else ratingsWaiting.push(fn);
  }

  function loadRatings() {
    return fetch('/data/hardware-ratings.json', { credentials: 'omit', cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('bad status'); return r.json(); })
      .then(function (j) { ratings = j; })
      .catch(function () { ratingsError = true; })
      .then(function () { ratingsWaiting.splice(0).forEach(function (fn) { fn(); }); });
  }

  /* ---------- data helpers ---------- */
  function byId(res, id) {
    for (var i = 0; i < res.cards.length; i++) if (res.cards[i].id === id) return res.cards[i];
    return null;
  }
  function S() { return (ratings.text && ratings.text.simple) || {}; }
  function shorten(s, max) {
    s = String(s).trim();
    return s.length > max ? s.slice(0, max - 1).replace(/[\s,.;:]+$/, '') + '\u2026' : s;
  }

  // One short sentence for "Couchbox menus" (how Couchbox draws).
  function menusSentence(res) {
    var t = S(), c = byId(res, 'drawing'), ov = byId(res, 'overall');
    var cls = res.machine.class;
    if (cls === 'arm' || cls === 'mac') return '';
    if (cls === 'pi4' || cls === 'pi5') return t.menusPi;
    if (cls === 'vm') return t.menusVm;
    if (!c) return '';
    var joined = c.lines.join(' ');
    if (c.status === 'good') return joined.indexOf('most likely draw with the Intel') >= 0 ? t.menusIntelTwo : t.menusIntel;
    return t.menusSoftware;
  }

  // One short sentence for Plex.
  function plexSentence(res) {
    var t = S(), c = byId(res, 'plex');
    var cls = res.machine.class;
    if (cls === 'arm' || cls === 'mac' || !c) return '';
    if (cls === 'pi4' || cls === 'pi5') return t.plexPi;
    var joined = c.lines.join(' ');
    var intel = /Quick Sync/.test(joined);
    var nvidia = /NVENC/.test(joined);
    var amd = /AMD graphics/.test(joined) && !/no hardware video help/.test(joined);
    if (cls === 'vm') return t.plexVm;
    if (intel && nvidia) return t.plexBoth;
    if (intel) return t.plexIntel;
    if (nvidia) return t.plexNvidia;
    if (amd) return t.plexAmd;
    return t.plexNone;
  }

  function chip(label, labelText) {
    return el('span', 'chip ' + (label === 'tested' ? 'chip-good' : 'chip-warn'), labelText);
  }

  function row(title, sentence, groups) {
    var r = el('div', 'srow');
    r.appendChild(el('h3', 'srow-title', title));
    var body = el('div', 'srow-body');
    if (sentence) body.appendChild(el('p', 'srow-text', sentence));
    if (groups) body.appendChild(groups);
    r.appendChild(body);
    return r;
  }

  // "Tested" only for the machine we really tested, and only when the file is a Windows dxdiag report.
  function allowTested(profile) {
    return !!profile && (!profile.source || profile.source === 'dxdiag') && !profile.estimateOnly && !profile.pi;
  }

  function gameGroups(games, profile) {
    var wrap = el('div', 'sgroups');
    [['well', 'Runs well'], ['might', 'Might run'], ['heavy', 'Too heavy']].forEach(function (g) {
      var list = games[g[0]] || [];
      if (!list.length) return;
      var line = el('p', 'sgroup sgroup-' + g[0]);
      line.appendChild(el('span', 'sgroup-name', g[1] + ': '));
      var txt = list.map(function (x) {
        return x.name + (x.note ? ' (' + x.note + ')' : '') + (x.tested && allowTested(profile) ? ' (tested)' : '');
      }).join(', ');
      line.appendChild(document.createTextNode(txt));
      wrap.appendChild(line);
    });
    return wrap;
  }

  function detectedTable(rows) {
    var tw = el('div', 'table-wrap');
    var table = el('table');
    var body = el('tbody');
    rows.forEach(function (r) {
      var tr = el('tr');
      var th = el('th', null, r.label);
      th.setAttribute('scope', 'row');
      tr.appendChild(th);
      tr.appendChild(el('td', null, r.value));
      body.appendChild(tr);
    });
    table.appendChild(body);
    tw.appendChild(table);
    return tw;
  }

  /* ---------- rendering ---------- */
  function renderResult(profile, parsed) {
    var res = C.rate(profile, ratings, { level: 2 });
    var t = S();
    clear(resultBox);
    if (res.machine.class === 'mac') {
      var hh = el('h2', 'verdict-title', res.summary.headline);
      hh.id = 'result-heading'; hh.setAttribute('tabindex', '-1');
      resultBox.appendChild(hh);
      return hh;
    }

    // Headline + chip
    var head = el('div', 'verdict');
    var headlineText = (res.machine.class === 'pi4' || res.machine.class === 'pi5') && ratings.text.headlinePi ? ratings.text.headlinePi : res.summary.headline;
    var h = el('h2', 'verdict-title', headlineText);
    h.id = 'result-heading';
    h.setAttribute('tabindex', '-1');
    head.appendChild(h);
    // The headline chip says "Tested" only for the machine we really tested; everything else is "Estimated".
    // "Tested on real hardware" only for the machine we really tested AND only from a dxdiag file.
    // Files from Linux/Mac and "Pick my parts" always say "Estimated".
    var isTested = !!res.machine.tested && allowTested(profile);
    var chipText = isTested ? ratings.text.testedLabel : (profile.estimateOnly ? ratings.text.estimatedLabel : res.summary.labelText);
    if (!/will not start/i.test(res.summary.headline)) head.appendChild(chip(isTested ? 'tested' : 'estimated', chipText));
    resultBox.appendChild(head);

    // One compact hardware line
    var parts = [];
    if (profile.cpu && profile.cpu.name) parts.push(profile.cpu.name + (profile.cpu.threads ? ' (' + profile.cpu.threads + ' threads)' : ''));
    if (profile.ramMb) parts.push(Math.round(profile.ramMb / 1024) + ' GB RAM');
    (profile.gpus || []).forEach(function (g) { if (g.name) parts.push(g.name); });
    if (parts.length) resultBox.appendChild(el('p', 'hw-line', parts.join(' \u00b7 ')));

    // Rows
    var rows = el('div', 'srows');
    var m = menusSentence(res);
    if (m) rows.appendChild(row('Couchbox menus', m));
    var p = plexSentence(res);
    if (p) rows.appendChild(row('Plex playback', p));
    var g = res.games;
    if (g && (g.well.length + g.might.length + g.heavy.length)) {
      rows.appendChild(row('Retro games', '', gameGroups(g, profile)));
    }
    if (rows.childNodes.length) resultBox.appendChild(rows);

    // Details (collapsed)
    var det = el('details', 'hw-details');
    det.appendChild(el('summary', null, 'Details'));
    var keptHead = el('h3', 'details-h', 'What we read from your file');
    if (parsed) {
      det.appendChild(keptHead);
      det.appendChild(detectedTable(res.detected));
      var n = parsed.dropped ? parsed.dropped.lines : 0;
      det.appendChild(el('p', 'thrown-away', "Thrown away: your PC's name and other personal details, and " + n + ' other line' + (n === 1 ? '' : 's') + '.'));
    }
    // Caveats, short
    var notes = [];
    var ov = byId(res, 'overall');
    (res.warnings || []).forEach(function (w) { notes.push(w); });
    (res.cards || []).forEach(function (c) {
      if (c.id === 'boot' || c.id === 'hdmi' || c.id === 'later') c.lines.forEach(function (l) { if (notes.indexOf(l) < 0) notes.push(l); });
    });
    (g && g.notes || []).forEach(function (l) { if (notes.indexOf(l) < 0) notes.push(l); });
    var plex = byId(res, 'plex');
    if (plex) plex.lines.forEach(function (l) { if (/Plex Pass/.test(l) && notes.indexOf(l) < 0) notes.push(l); });
    if (notes.length) {
      det.appendChild(el('h3', 'details-h', 'Notes'));
      var ul = el('ul', 'details-notes');
      notes.forEach(function (x) { ul.appendChild(el('li', null, x)); });
      det.appendChild(ul);
    }
    det.appendChild(el('h3', 'details-h', 'How we rate'));
    var rateP = el('p', null, 'Only one machine is tested: a GEEKOM IT15 (Intel Core Ultra 5 225H, Intel Arc graphics). Everything else is an estimate. ');
    var a = el('a', null, 'What we have tested');
    a.href = '/hardware/';
    rateP.appendChild(a);
    det.appendChild(rateP);
    resultBox.appendChild(det);
    return h;
  }

  function renderError(message) {
    clear(resultBox);
    var p = el('p', 'plain-error', message);
    p.setAttribute('role', 'alert');
    p.setAttribute('tabindex', '-1');
    resultBox.appendChild(p);
    return p;
  }

  /* ---------- file handling ---------- */
  function readFile(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsArrayBuffer(file);
    });
  }

  function showReset(show) { if (resetButton) resetButton.hidden = !show; }
  function finish(node) {
    showReset(true);
    if (node && node.focus) node.focus();
  }

  function handleFile(file) {
    if (!file) return;
    resultBox.setAttribute('aria-busy', 'true');
    if (file.size > C.MAX_BYTES) {
      finish(renderError("That file is too big to be a dxdiag file. In dxdiag, click \"Save All Information...\" and use that .txt file."));
      resultBox.removeAttribute('aria-busy');
      return;
    }
    readFile(file).then(function (buf) {
      whenRatings(function () {
        var node;
        if (ratingsError) node = renderError("We couldn't load the rating data. Please reload the page and try again.");
        else {
          var dec = C.decodeBytes(new Uint8Array(buf));
          var parsed = dec.error ? { ok: false, message: dec.message } : C.parseProfileFile(dec.text);
          if (!parsed.ok) node = renderError(shortBad(parsed.message));
          else {
            try { node = renderResult(parsed.profile, parsed); }
            catch (e) { node = renderError("We couldn't read that file. Please try another dxdiag file."); }
          }
        }
        resultBox.removeAttribute('aria-busy');
        finish(node);
      });
    }, function () {
      finish(renderError("We couldn't read that file. Please try another file."));
      resultBox.removeAttribute('aria-busy');
    });
  }

  var ROUTE_BAD = {
    linux: 'That doesn\'t look like a Couchbox profile file. Run the command above and upload couchbox-profile.txt.',
    noos: 'That doesn\'t look like a Couchbox profile file. Run the command above and upload couchbox-profile.txt.',
    mac: 'That doesn\'t look like a Mac report. Run the command above and upload couchbox-profile.txt.'
  };

  // Bad files get ONE plain line.
  function shortBad(msg) {
    if (ROUTE_BAD[route] && !/language/i.test(msg || '') && !/empty/i.test(msg || '')) return ROUTE_BAD[route];
    if (/language we can't read/i.test(msg || '')) return "This looks like a dxdiag file in a Windows language we can't read yet. Try again with Windows set to English.";
    if (/empty/i.test(msg || '')) return "That file is empty. In dxdiag, click \"Save All Information...\" and use that .txt file.";
    return "That doesn't look like a dxdiag file. In dxdiag, click \"Save All Information...\" and use that .txt file.";
  }

  function resetCheck() {
    clear(resultBox);
    fileInput.value = '';
    showReset(false);
    fileInput.focus();
  }


  /* ---------- "What computer is this?" switch ---------- */
  var route = 'windows';
  var routes = Array.prototype.slice.call(document.querySelectorAll('.route'));
  var uploadBox = dropzone;
  var privacyLine = document.getElementById('privacy-line');
  var uploadLabel = document.getElementById('upload-label');

  function setRoute(r) {
    route = r;
    routes.forEach(function (sec) { sec.hidden = sec.getAttribute('data-route') !== r; });
    var noFile = r === 'pi' || r === 'parts';
    uploadBox.hidden = noFile;
    if (privacyLine) privacyLine.hidden = noFile;
    if (uploadLabel) uploadLabel.textContent = (r === 'linux' || r === 'noos' || r === 'mac') ? 'Upload your profile file' : 'Upload your dxdiag file';
    clear(resultBox);
    fileInput.value = '';
    showReset(false);
    if (r === 'pi') showPi();
  }

  Array.prototype.forEach.call(document.querySelectorAll('input[name="kind"]'), function (radio) {
    radio.addEventListener('change', function () { if (radio.checked) setRoute(radio.value); });
  });

  /* ---------- Raspberry Pi: no file ---------- */
  function showPi() {
    whenRatings(function () {
      if (ratingsError) { renderError("We couldn't load the rating data. Please reload the page."); return; }
      var sel = document.querySelector('input[name="pi"]:checked');
      var pi = sel ? sel.value : 'pi4';
      renderResult({ pi: pi, cpu: { name: pi === "pi5" ? "Raspberry Pi 5" : "Raspberry Pi 4" }, gpus: [], firmware: "unknown", os: {} }, null);
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('input[name="pi"]'), function (radio) {
    radio.addEventListener('change', function () { if (radio.checked && route === 'pi') showPi(); });
  });

  /* ---------- Pick my parts: no file ---------- */
  function fillSelect(sel, items, text) {
    if (!sel) return;
    items.forEach(function (it) {
      var o = document.createElement('option');
      o.value = it.id;
      o.textContent = text(it);
      sel.appendChild(o);
    });
  }
  function setupParts() {
    whenRatings(function () {
      if (ratingsError || !ratings.picker) return;
      fillSelect(document.getElementById('part-cpu'), ratings.picker.cpu, function (x) { return x.label; });
      fillSelect(document.getElementById('part-gpu'), ratings.picker.gpu, function (x) { return x.label; });
      fillSelect(document.getElementById('part-ram'), ratings.picker.ram.map(function (g) { return { id: String(g), gb: g }; }), function (x) { return x.gb + ' GB'; });
      var ram = document.getElementById('part-ram');
      if (ram) ram.value = '16';
    });
  }
  function showParts() {
    whenRatings(function () {
      if (ratingsError || !ratings.picker) { renderError("We couldn't load the rating data. Please reload the page."); return; }
      var cpu = ratings.picker.cpu.filter(function (x) { return x.id === document.getElementById('part-cpu').value; })[0] || ratings.picker.cpu[0];
      var gpu = ratings.picker.gpu.filter(function (x) { return x.id === document.getElementById('part-gpu').value; })[0] || ratings.picker.gpu[0];
      var gb = parseInt(document.getElementById('part-ram').value, 10) || 16;
      var profile = {
        estimateOnly: true,
        cpu: { name: cpu.match, threads: cpu.threads },
        ramMb: gb * 1024,
        firmware: 'unknown',
        os: {},
        gpus: [{ name: gpu.name, vendorName: gpu.vendorName, vendorId: null, deviceId: null, integrated: gpu.integrated, dedicatedMb: null, mode: null }]
      };
      renderResult(profile, null);
    });
  }
  var partsGo = document.getElementById('parts-go');
  if (partsGo) partsGo.addEventListener('click', showParts);

  /* ---------- copy buttons ---------- */
  Array.prototype.forEach.call(document.querySelectorAll('.copy-btn'), function (btn) {
    btn.addEventListener('click', function () {
      var src = document.getElementById(btn.getAttribute('data-copy'));
      if (!src) return;
      var text = src.textContent;
      var done = function () { var old = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = old; }, 1500); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, function () { selectText(src); });
      } else selectText(src);
    });
  });
  function selectText(node) {
    try {
      var range = document.createRange();
      range.selectNodeContents(node);
      var sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
    } catch (e) { /* nothing */ }
  }

  /* ---------- wiring ---------- */
  fileInput.addEventListener('change', function () {
    var f = fileInput.files && fileInput.files[0];
    if (f) handleFile(f);
  });
  if (resetButton) resetButton.addEventListener('click', resetCheck);

  var depth = 0;
  function over(on) { dropzone.classList.toggle('is-over', on); }
  dropzone.addEventListener('dragenter', function (e) { e.preventDefault(); depth++; over(true); });
  dropzone.addEventListener('dragover', function (e) {
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    over(true);
  });
  dropzone.addEventListener('dragleave', function () { depth = Math.max(0, depth - 1); if (!depth) over(false); });
  dropzone.addEventListener('drop', function (e) {
    e.preventDefault();
    depth = 0;
    over(false);
    var f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f) handleFile(f);
  });
  // A file dropped beside the button must not make the browser open it and leave this page.
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  loadRatings();
  setupParts();
})();
