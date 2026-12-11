---
title: Supported hardware
description: What Couchbox runs on, and what we have tested on real hardware.
path: /hardware/
nav: 3
nav_label: Supported hardware
---
<div class="wrap">

<h1>Supported hardware</h1>
<p class="lead">Here is what Couchbox runs on, said honestly. We list what we have tested and what we have not.</p>

<div class="table-wrap">
<table>
<caption class="sr-only">Kinds of machine and how much they have been tested</caption>
<thead><tr><th scope="col">Kind of machine</th><th scope="col">Image</th><th scope="col">Status</th></tr></thead>
<tbody>
<tr><th scope="row">x86_64 UEFI PC</th><td><code>pc</code></td><td><span class="chip chip-good">Tested on real hardware (one PC)</span></td></tr>
<tr><th scope="row">Raspberry Pi 4</th><td><code>pi4</code></td><td><span class="chip chip-warn">Image built, not tested on a real Pi yet</span></td></tr>
<tr><th scope="row">Raspberry Pi 5</th><td><code>pi5</code></td><td><span class="chip chip-warn">Image built, not tested on a real Pi yet</span></td></tr>
</tbody>
</table>
</div>

<h2>What we have tested</h2>
<div class="card">
<p>One machine: a GEEKOM IT15 mini PC (Intel Core Ultra 5 225H, Intel graphics) running Couchbox.</p>
<ul>
<li>Drawing with the graphics chip works on the Intel graphics.</li>
<li>NES games are smooth.</li>
<li>Sound over HDMI works.</li>
</ul>
<p>We have not tested any other model.</p>
</div>

<h2>Graphics</h2>
<ul>
<li>PCs with Intel graphics draw with the graphics chip automatically. If the picture fails to appear, Couchbox goes back to software drawing by itself.</li>
<li>Other graphics (AMD, NVIDIA) run on software drawing for now. We have not tested them.</li>
</ul>

<h2>Retro Games</h2>
<ul>
<li>Retro Games is PC only for now. On a Pi, the Store says "Not for this box".</li>
<li>You need about 1 GB to download and about 3 GB of free space.</li>
</ul>

<h2>Raspberry Pi</h2>
<p>The Raspberry Pi 4 and 5 images are built, but they have not been run on a real Pi yet.</p>

<h2>4K and your TV</h2>
<p>On the tested box, the TV link ran at 4K 30 Hz. Some TVs need an HDMI setting to get 4K at 60 Hz. On Samsung TVs it is often called "Input Signal Plus".</p>

<h2>What you need to install</h2>
<p>A USB stick for a PC, or an SD card for a Pi. See <a href="/download/">Download</a> for the steps.</p>

<h2>Controllers and remotes</h2>
<p>See <a href="/devices/">Known compatible devices</a> for the controllers, remotes, keyboards and mice we have tried.</p>

<p class="note">Want to know how Couchbox might run on your own PC? Try <a href="/how-will-it-run/">How will it run?</a>. It is a quick check that runs in your browser. Nothing is sent anywhere.</p>

</div>
