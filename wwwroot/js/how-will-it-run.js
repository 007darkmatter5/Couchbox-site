/*
 * Couchbox "How will it run?" page: the DOM part.
 * Everything happens in this browser tab. The only network request is a same-origin
 * GET of /data/hardware-ratings.json. Nothing you drop or choose is sent, saved or logged:
 * no requests with your data, no cookies, no browser storage.
 * Text from the file is only ever shown as plain text (never as HTML).
 */
(function () {
  'use strict';

  var C = window.CouchboxCheck;
  var ratings = null;
  var ratingsError = false;
  var ratingsWaiting = [];

  var level1Box = document.getElementById('level1-result');
  var level2Box = document.getElementById('level2-result');
  var dropzone = document.getElementById('dropzone');
  var fileInput = document.getElementById('dxfile');
  var resetButton = document.getElementById('reset-check');
  if (!C || !level1Box || !level2Box || !dropzone || !fileInput) { window.__cbxReady = true; return; }

  var STATUS_WORDS = { good: '✔ Looks good', maybe: '! Watch out', bad: '✖ Will not work', info: 'i Good to know', later: 'Not yet' };

  /* ---------- small DOM helpers (textContent only) ---------- */
  function el(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }
  function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }

  /* ---------- rendering ---------- */
  function chip(result) {
    return el('span', 'chip ' + (result.label === 'tested' ? 'chip-good' : 'chip-warn'), result.labelText);
  }

  function gameGroup(titleText, items, kind) {
    var wrap = el('div', 'game-group game-' + kind);
    wrap.appendChild(el('h5', null, titleText + ' (' + items.length + ')'));
    if (!items.length) { wrap.appendChild(el('p', 'game-none', 'None')); return wrap; }
    var ul = el('ul', 'game-list');
    items.forEach(function (g) {
      var li = el('li');
      li.appendChild(el('span', 'game-name', g.name));
      if (g.note) li.appendChild(el('span', 'game-note', ' (' + g.note + ')'));
      if (g.tested) {
        li.appendChild(document.createTextNode(' '));
        li.appendChild(el('span', 'chip chip-good', ratings.text.testedLabel));
      }
      ul.appendChild(li);
    });
    wrap.appendChild(ul);
    return wrap;
  }

  function resultCard(card, res) {
    var art = el('article', 'result-card status-' + card.status + (card.id ? ' card-' + String(card.id).replace(/[^a-z0-9-]/gi, '') : ''));
    art.appendChild(el('h4', null, card.title));
    var badges = el('p', 'result-badges');
    badges.appendChild(el('span', 'status status-' + card.status, STATUS_WORDS[card.status] || ''));
    if (card.status !== 'later') { badges.appendChild(document.createTextNode(' ')); badges.appendChild(chip(card)); }
    art.appendChild(badges);
    var ul = el('ul', 'result-lines');
    card.lines.forEach(function (l) { ul.appendChild(el('li', null, l)); });
    art.appendChild(ul);
    if (card.id === 'retro') {
      var groups = el('div', 'game-groups');
      var hasAny = res.games.well.length + res.games.might.length + res.games.heavy.length > 0;
      if (hasAny) {
        groups.appendChild(gameGroup(ratings.text.groups.well, res.games.well, 'well'));
        groups.appendChild(gameGroup(ratings.text.groups.might, res.games.might, 'might'));
        groups.appendChild(gameGroup(ratings.text.groups.heavy, res.games.heavy, 'heavy'));
        art.appendChild(groups);
      }
    }
    return art;
  }

  function detectedTable(rows, headingText) {
    var wrap = el('div', 'detected');
    wrap.appendChild(el('h4', null, headingText));
    var tw = el('div', 'table-wrap');
    var table = el('table');
    table.appendChild(el('caption', 'sr-only', headingText));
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
    wrap.appendChild(tw);
    return wrap;
  }

  function renderResult(box, res, extra) {
    clear(box);
    var head = el('div', 'result-head');
    if (res.banner) head.appendChild(el('p', 'note', res.banner));
    var h = el('h3', 'result-heading', res.summary.headline);
    h.id = box.id + '-heading';
    h.setAttribute('tabindex', '-1');
    head.appendChild(h);
    if (res.summary.detail) head.appendChild(el('p', 'result-detail', res.summary.detail));
    var lab = el('p', 'result-label');
    lab.appendChild(chip(res.summary));
    head.appendChild(lab);
    box.appendChild(head);
    var grid = el('div', 'result-grid');
    res.cards.forEach(function (c) { grid.appendChild(resultCard(c, res)); });
    box.appendChild(grid);
    if (res.warnings && res.warnings.length) {
      res.warnings.forEach(function (w) { box.appendChild(el('p', 'note', w)); });
    }
    if (extra && extra.keptHeading) {
      box.appendChild(detectedTable(res.detected, extra.keptHeading));
      if (extra.droppedText) box.appendChild(el('p', 'thrown-away', extra.droppedText));
    } else if (res.detected.length) {
      box.appendChild(detectedTable(res.detected, 'What your browser shared'));
    }
    return h;
  }

  function renderError(box, message) {
    clear(box);
    var wrap = el('div', 'check-error');
    wrap.setAttribute('role', 'alert');
    var h = el('h3', 'result-heading', 'We could not read that file');
    h.setAttribute('tabindex', '-1');
    wrap.appendChild(h);
    wrap.appendChild(el('p', null, message));
    box.appendChild(wrap);
    return h;
  }

  /* ---------- data ---------- */
  function whenRatings(fn) {
    if (ratings) fn(); else if (!ratingsError) ratingsWaiting.push(fn);
  }

  function loadRatings() {
    return fetch('/data/hardware-ratings.json', { credentials: 'omit', cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('bad status'); return r.json(); })
      .then(function (j) { ratings = j; })
      .catch(function () { ratingsError = true; });
  }

  /* ---------- Level 1: what the browser shares ---------- */
  function webglInfo() {
    var out = { renderer: '', vendor: '' };
    try {
      var canvas = document.createElement('canvas');
      var gl = null;
      ['webgl2', 'webgl', 'experimental-webgl'].some(function (name) {
        try { gl = canvas.getContext(name); } catch (e) { gl = null; }
        return !!gl;
      });
      if (!gl) return out;
      // Firefox calls WEBGL_debug_renderer_info deprecated and gives the real name through RENDERER, so ask
      // RENDERER first there and use the extension only if that answer is generic. Chrome, Edge and the
      // others give the real name through the extension, so ask that first and fall back to RENDERER.
      var generic = /^\s*(|mozilla|webkit|webkit webgl|google inc\.?|no-?name)\s*$/i;
      var firefox = /Firefox\//.test(navigator.userAgent || '');
      var fromParam = function () {
        out.renderer = String(gl.getParameter(gl.RENDERER) || '');
        out.vendor = String(gl.getParameter(gl.VENDOR) || '');
      };
      var fromExt = function () {
        var ext = gl.getExtension('WEBGL_debug_renderer_info');
        if (!ext) return;
        out.renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || out.renderer);
        out.vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || out.vendor);
      };
      if (firefox) { fromParam(); if (generic.test(out.renderer)) fromExt(); }
      else { fromExt(); if (!out.renderer || generic.test(out.renderer)) fromParam(); }
    } catch (e) { /* leave it hidden */ }
    return out;
  }

  function runLevelOne() {
    var gl = webglInfo();
    var guess = C.guessFromBrowser({
      renderer: gl.renderer,
      vendor: gl.vendor,
      threads: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
      deviceMemory: typeof navigator.deviceMemory === 'number' ? navigator.deviceMemory : null,
      screenW: window.screen ? window.screen.width : 0,
      screenH: window.screen ? window.screen.height : 0,
      dpr: window.devicePixelRatio || 1
    });
    renderResult(level1Box, C.rate(guess, ratings, { level: 1 }));
    level1Box.removeAttribute('aria-busy');
  }

  /* ---------- Level 2: the dxdiag file ---------- */
  function readFile(file) {
    if (file.arrayBuffer) return file.arrayBuffer();
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(fr.result); };
      fr.onerror = function () { reject(fr.error); };
      fr.readAsArrayBuffer(file);
    });
  }

  function showReset(show) {
    if (resetButton) resetButton.hidden = !show;
  }

  function finish(heading) {
    showReset(true);
    if (heading && heading.focus) heading.focus();
  }

  function handleFile(file) {
    if (!file) return;
    level2Box.setAttribute('aria-busy', 'true');
    if (ratingsError) {
      finish(renderError(level2Box, "We could not load the rating data, so we can't check your file. Please reload the page and try again."));
      level2Box.removeAttribute('aria-busy');
      return;
    }
    if (file.size > C.MAX_BYTES) {
      finish(renderError(level2Box, 'That file is too big to be a dxdiag file (over 6 MB). In dxdiag, click \'Save All Information\' and choose the .txt file it makes.'));
      level2Box.removeAttribute('aria-busy');
      return;
    }
    readFile(file).then(function (buf) {
      whenRatings(function () {
        var dec = C.decodeBytes(new Uint8Array(buf));
        var heading;
        if (dec.error) heading = renderError(level2Box, dec.message);
        else {
          var parsed = C.parseDxdiag(dec.text);
          if (!parsed.ok) heading = renderError(level2Box, parsed.message);
          else {
            var res = C.rate(parsed.profile, ratings, { level: 2 });
            var n = parsed.dropped.lines;
            heading = renderResult(level2Box, res, {
              keptHeading: 'Here is what we read from your file',
              droppedText: "Thrown away: your PC's name and other personal details, and " + n + ' other line' + (n === 1 ? '' : 's') + '.'
            });
          }
        }
        level2Box.removeAttribute('aria-busy');
        finish(heading);
      });
    }, function () {
      finish(renderError(level2Box, "We couldn't read that file. Please try again, or choose a different file."));
      level2Box.removeAttribute('aria-busy');
    });
  }

  function resetCheck() {
    clear(level2Box);
    fileInput.value = '';
    showReset(false);
    fileInput.focus();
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
  // A file dropped beside the zone must not make the browser open it and leave this page.
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  /* ---------- start ---------- */
  loadRatings().then(function () {
    if (ratingsError) {
      clear(level1Box);
      level1Box.appendChild(el('p', 'note', "We could not load the rating data, so the quick guess can't run. Please reload the page."));
      if (ratingsWaiting.splice(0).length) {
        finish(renderError(level2Box, "We could not load the rating data, so we can't check your file. Please reload the page and try again."));
        level2Box.removeAttribute('aria-busy');
      }
    } else {
      try { runLevelOne(); } catch (e) {
        clear(level1Box);
        level1Box.appendChild(el('p', 'note', "The quick guess did not work in this browser. Use the exact check below."));
      }
      ratingsWaiting.splice(0).forEach(function (fn) { fn(); });
    }
    window.__cbxReady = true;
  });
})();
