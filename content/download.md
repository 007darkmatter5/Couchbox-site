---
title: Download
description: How to put Couchbox on a USB stick or SD card, using Windows.
path: /download/
nav: 4
---
<div class="wrap">

<h1>Download</h1>

<p class="notice"><strong>Early software.</strong> Couchbox is early, pre-release software. It works, but expect rough edges. Installing erases the disk you pick, so use an empty USB stick or SD card. For "Install to this PC", pick an internal drive you don't need.</p>

<p class="buttons"><a class="button" href="https://github.com/007darkmatter5/Couchbox/releases">Open the latest release on GitHub</a></p>
<p>All releases so far are pre-releases. On that page, "latest" may show the newest pre-release. Take the one with the highest version number.</p>

<h2>Which file?</h2>
<p>Each release has these files. In the names, <code>&lt;version&gt;</code> stands for the version number.</p>
<ul>
<li><code>couchbox-&lt;version&gt;-pc.img.xz</code> for a PC.</li>
<li><code>couchbox-&lt;version&gt;-pi4.img.xz</code> for a Raspberry Pi 4.</li>
<li><code>couchbox-&lt;version&gt;-pi5.img.xz</code> for a Raspberry Pi 5.</li>
<li><code>SHA256SUMS.txt</code> to check your download.</li>
</ul>
<p>The image files are big, about 0.5 to 0.6 GB each.</p>

<h2>Check the download (optional)</h2>
<p>In PowerShell, run this in the folder with the file:</p>
<pre><code>Get-FileHash .\couchbox-&lt;version&gt;-pc.img.xz -Algorithm SHA256</code></pre>
<p>Compare the result with the matching line in <code>SHA256SUMS.txt</code>. They should be the same.</p>

<h2>Write it to a USB stick or SD card</h2>
<p>We use Raspberry Pi Imager. It works on Windows, and it is the method the project documents.</p>
<ol>
<li>Open Raspberry Pi Imager.</li>
<li>Choose your device, or skip this step.</li>
<li>Choose OS, then Use custom. Pick the <code>.img.xz</code> file itself. Don't unpack it.</li>
<li>Choose your USB stick (PC) or SD card (Pi).</li>
<li>Write. This erases everything on that stick or card.</li>
</ol>

<h2>Start it up</h2>
<h3>On a PC</h3>
<ol>
<li>Plug the stick into the PC.</li>
<li>Start the PC and boot from the USB stick with UEFI. The boot-menu key depends on the maker. Common ones are F12, F10, F8, Esc and F7, but this is not guaranteed.</li>
<li>The stick is the system disk. The PC image also offers "Install to this PC" in Settings.</li>
</ol>
<h3>On a Raspberry Pi 4 or 5</h3>
<ol>
<li>Put the card in the SD slot and power on.</li>
<li>Leave the Pi's boot order alone.</li>
</ol>

<p>You should see the Home tiles.</p>

<h2>After that</h2>
<p>Couchbox updates itself overnight, at about 3 AM. You can also open Settings, then Updates, and choose Check for updates or Update now.</p>

</div>
