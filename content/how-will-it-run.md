---
title: How will it run?
description: Check your Windows PC in a minute. A quick guess from your browser, or an exact check from a dxdiag file that never leaves your computer.
path: /how-will-it-run/
nav: 4
nav_label: How will it run?
script: /js/hwcheck.js, /js/how-will-it-run.js
---
<div class="wrap">

<h1>How will it run?</h1>
<p class="lead">Find out how Couchbox might run on your Windows PC. It takes a minute, and everything stays in this browser tab.</p>

<noscript><p class="notice"><strong>This check needs JavaScript.</strong> Turn JavaScript on for this page to use it. The page does not send anything anywhere. Or look at <a href="/hardware/">Supported hardware</a> to see what we have tested.</p></noscript>

<p class="note">This check helps you decide. It does not decide anything for you, and it never changes anything on your PC. Couchbox is early software, so please treat every answer here as a rough guide.</p>

<h2 id="step-1">Step 1: a quick guess</h2>
<p>This runs by itself when the page opens. It only uses what your browser already shares with every website: the name of your graphics chip, how many processor threads you have, and a rough memory figure.</p>

<div class="check-result" id="level1-result" aria-live="polite" aria-busy="true">
<p>Looking at what your browser shares&hellip;</p>
</div>

<h2 id="step-2">Step 2: the exact check</h2>
<p>A browser hides a lot, so for a better answer, let Windows tell us. It makes a small text file about your PC. Here is how:</p>
<ol class="steps">
<li>Press <kbd>Windows</kbd> + <kbd>R</kbd> on your keyboard.</li>
<li>Type <code>dxdiag</code> and press Enter. If Windows asks about checking drivers, either answer is fine.</li>
<li>Wait for the bar at the bottom to finish, then click <strong>Save All Information</strong> and save the file (for example on your desktop).</li>
<li>Drop that file below, or choose it.</li>
</ol>

<p class="privacy-box"><strong>Your file stays on this page.</strong> Nothing is uploaded or sent anywhere. We only read the hardware lines, and we throw away your PC's name and everything else personal.</p>

<div class="dropzone" id="dropzone">
<input class="file-input" type="file" id="dxfile" accept=".txt,text/plain">
<label class="dropzone-label" for="dxfile"><span class="dropzone-big">Drop your dxdiag file here</span><span class="dropzone-small">or press Enter, or click, to choose the file (a .txt file)</span></label>
</div>

<div class="check-result" id="level2-result" aria-live="polite"></div>
<p class="reset-row"><button type="button" class="button button-quiet" id="reset-check" hidden>Check another file</button></p>

<h2 id="how-we-rate">How we rate</h2>
<p>Every answer carries one of two labels, so you can see how much to trust it:</p>
<ul class="rate-key">
<li><span class="chip chip-good">Tested on real hardware</span> We ran Couchbox on this kind of machine and checked this part.</li>
<li><span class="chip chip-warn">Estimated</span> We worked it out from the parts in your PC and from what we know. We have not run Couchbox on it.</li>
</ul>
<p>Only one machine is tested: a GEEKOM IT15 mini PC (Intel Core Ultra 5 225H, Intel Arc graphics). Only the parts we really checked on it can say "tested". Everything else is an estimate, even if it looks like a good match. The quick guess in Step 1 is always an estimate. See <a href="/hardware/">What we have tested</a> for the details.</p>
<p>The game lists copy the "What this box can run" page on the TV. Couchbox plays NES and SNES games today, so the other systems are about how heavy they are for your hardware, not a promise that they are in Couchbox.</p>
<p>Nothing you drop or choose here is sent, saved or logged. See <a href="/privacy/">Privacy</a>.</p>

</div>
