---
title: How will it run?
description: Upload a dxdiag file from Windows and see how Couchbox would run on your PC. The file stays in your browser.
path: /how-will-it-run/
nav: 4
nav_label: How will it run?
script: /js/hwcheck.js, /js/how-will-it-run.js
---
<div class="wrap hw">

<h1>How will it run?</h1>
<p class="lead">Upload a report from Windows' built-in DirectX Diagnostic Tool (dxdiag) and see how Couchbox would run on your PC. (<a href="https://support.microsoft.com/en-us/windows/hardware/display-graphics/which-version-of-directx-is-on-your-pc" rel="noopener">Microsoft's help page</a>)</p>

<noscript><p class="notice"><strong>This check needs JavaScript.</strong> Turn JavaScript on for this page to use it.</p></noscript>

<ol class="steps steps-short">
<li>Press <kbd>Win</kbd> + <kbd>R</kbd>, type <code>dxdiag</code> and press Enter. It's already on your PC.</li>
<li>Wait for the bar at the bottom to finish.</li>
<li>Click <strong>Save All Information...</strong> and save the file.</li>
<li>Upload it here.</li>
</ol>
<p class="privacy-line">Your file stays in your browser and is never sent.</p>

<div class="dropzone upload-btn" id="dropzone">
<input class="file-input" type="file" id="dxfile" accept=".txt,text/plain">
<label class="dropzone-label upload-label" for="dxfile"><span class="dropzone-big">Upload your dxdiag file</span><span class="dropzone-small">or drag it onto this button</span></label>
</div>

<div class="check-result" id="result" aria-live="polite"></div>
<p class="reset-row"><button type="button" class="button button-quiet" id="reset-check" hidden>Check another file</button></p>

</div>
