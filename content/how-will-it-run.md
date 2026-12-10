---
title: How will it run?
description: See how Couchbox would run on your computer. Use a dxdiag file from Windows, a short command on Linux or a Mac, or pick your parts.
path: /how-will-it-run/
nav: 4
nav_label: How will it run?
script: /js/hwcheck.js, /js/how-will-it-run.js
---
<div class="wrap hw">

<h1>How will it run?</h1>

<fieldset class="kind-switch">
<legend>What computer is this?</legend>
<div class="kind-options">
<label><input type="radio" name="kind" value="windows" checked><span>Windows</span></label>
<label><input type="radio" name="kind" value="linux"><span>Linux</span></label>
<label><input type="radio" name="kind" value="noos"><span>No OS / blank PC</span></label>
<label><input type="radio" name="kind" value="mac"><span>Mac</span></label>
<label><input type="radio" name="kind" value="pi"><span>Raspberry Pi</span></label>
<label><input type="radio" name="kind" value="parts"><span>Pick my parts</span></label>
</div>
</fieldset>

<noscript><p class="notice"><strong>This check needs JavaScript.</strong> Turn JavaScript on for this page to use it.</p></noscript>

<section class="route" data-route="windows">
<p class="lead">Upload a report from Windows' built-in DirectX Diagnostic Tool (dxdiag) and see how Couchbox would run on your PC. (<a href="https://support.microsoft.com/en-us/windows/hardware/display-graphics/which-version-of-directx-is-on-your-pc" rel="noopener">Microsoft's help page</a>)</p>
<ol class="steps steps-short">
<li>Press <kbd>Win</kbd> + <kbd>R</kbd>, type <code>dxdiag</code> and press Enter. It's already on your PC.</li>
<li>Wait for the bar at the bottom to finish.</li>
<li>Click <strong>Save All Information...</strong> and save the file.</li>
<li>Upload it here.</li>
</ol>
</section>

<section class="route" data-route="linux" hidden>
<p class="lead">Run one command in a terminal. It uses only tools that come with Ubuntu and needs no password.</p>
<div class="cmd">
<pre><code id="linux-cmd">{
echo "Couchbox hardware profile 1"
echo "Architecture: $(uname -m)"
awk -F= '/^(NAME|VERSION)=/{v=$2; gsub(/^"|"$/,"",v); print $1 ": " v}' /etc/os-release
[ -r /proc/device-tree/model ] &amp;&amp; echo "Board: $(tr -d '\0' &lt; /proc/device-tree/model)"
echo "Firmware: $([ -d /sys/firmware/efi ] &amp;&amp; echo UEFI || echo BIOS)"
echo "== Processor =="
lscpu
echo "== Memory =="
free -m
echo "== Graphics =="
for d in /sys/bus/pci/devices/*; do
  case "$(cat "$d/class")" in
    0x03*) echo "PCI $(basename "$d"): vendor=$(cat "$d/vendor") device=$(cat "$d/device")" ;;
  esac
done
echo "== Display =="
for m in /sys/class/drm/card*-*/modes; do
  [ -r "$m" ] &amp;&amp; head -n 1 "$m"
done
} &gt; ~/couchbox-profile.txt 2&gt;/dev/null
echo "Saved ~/couchbox-profile.txt"</code></pre>
<button type="button" class="button button-quiet copy-btn" data-copy="linux-cmd">Copy command</button>
</div>
<ol class="steps steps-short">
<li>Open a terminal and paste the command.</li>
<li>Upload <code>couchbox-profile.txt</code> from your home folder.</li>
</ol>
</section>

<section class="route" data-route="noos" hidden>
<p class="lead">A PC with no system yet can be checked with a free Ubuntu USB stick, without installing anything.</p>
<ol class="steps steps-short">
<li>On another Windows PC, download Ubuntu (<a href="https://ubuntu.com/download/desktop" rel="noopener">ubuntu.com/download/desktop</a>) and write it to a USB stick with Rufus.</li>
<li>Plug the stick into this PC, start it from the stick, and choose <strong>Try Ubuntu</strong>.</li>
<li>Open a terminal and paste the command below. Then copy <code>couchbox-profile.txt</code> to the USB stick, or upload it in that browser.</li>
</ol>
<div class="cmd">
<pre><code id="noos-cmd">{
echo "Couchbox hardware profile 1"
echo "Architecture: $(uname -m)"
awk -F= '/^(NAME|VERSION)=/{v=$2; gsub(/^"|"$/,"",v); print $1 ": " v}' /etc/os-release
[ -r /proc/device-tree/model ] &amp;&amp; echo "Board: $(tr -d '\0' &lt; /proc/device-tree/model)"
echo "Firmware: $([ -d /sys/firmware/efi ] &amp;&amp; echo UEFI || echo BIOS)"
echo "== Processor =="
lscpu
echo "== Memory =="
free -m
echo "== Graphics =="
for d in /sys/bus/pci/devices/*; do
  case "$(cat "$d/class")" in
    0x03*) echo "PCI $(basename "$d"): vendor=$(cat "$d/vendor") device=$(cat "$d/device")" ;;
  esac
done
echo "== Display =="
for m in /sys/class/drm/card*-*/modes; do
  [ -r "$m" ] &amp;&amp; head -n 1 "$m"
done
} &gt; ~/couchbox-profile.txt 2&gt;/dev/null
echo "Saved ~/couchbox-profile.txt"</code></pre>
<button type="button" class="button button-quiet copy-btn" data-copy="noos-cmd">Copy command</button>
</div>
</section>

<section class="route" data-route="mac" hidden>
<p class="lead">Run one command in Terminal on your Mac.</p>
<div class="cmd">
<pre><code id="mac-cmd">system_profiler SPHardwareDataType SPDisplaysDataType &gt; ~/couchbox-profile.txt</code></pre>
<button type="button" class="button button-quiet copy-btn" data-copy="mac-cmd">Copy command</button>
</div>
<ol class="steps steps-short">
<li>Open Terminal (in Applications, then Utilities) and paste the command.</li>
<li>Upload <code>couchbox-profile.txt</code> from your home folder.</li>
</ol>
</section>

<section class="route" data-route="pi" hidden>
<p class="lead">Pick your Raspberry Pi.</p>
<div class="kind-options pi-options">
<label><input type="radio" name="pi" value="pi4" checked><span>Raspberry Pi 4</span></label>
<label><input type="radio" name="pi" value="pi5"><span>Raspberry Pi 5</span></label>
</div>
</section>

<section class="route" data-route="parts" hidden>
<p class="lead">Pick the parts of your PC.</p>
<div class="parts">
<label>Processor <select id="part-cpu"></select></label>
<label>Graphics <select id="part-gpu"></select></label>
<label>Memory (RAM) <select id="part-ram"></select></label>
</div>
<p><button type="button" class="button" id="parts-go">Show result</button></p>
</section>

<p class="privacy-line" id="privacy-line">Your file stays in your browser and is never sent.</p>

<div class="dropzone upload-btn" id="dropzone">
<input class="file-input" type="file" id="dxfile" accept=".txt,text/plain">
<label class="dropzone-label upload-label" for="dxfile"><span class="dropzone-big" id="upload-label">Upload your dxdiag file</span><span class="dropzone-small">or drag it onto this button</span></label>
</div>

<div class="check-result" id="result" aria-live="polite"></div>
<p class="reset-row"><button type="button" class="button button-quiet" id="reset-check" hidden>Check another file</button></p>

</div>
