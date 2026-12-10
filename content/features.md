---
title: Features
description: What Couchbox can do today, and what is planned for later.
path: /features/
nav: 2
---
<div class="wrap">

<h1>Features</h1>
<p class="lead">This page lists what Couchbox does now. Things that are not ready yet are at the bottom, under <a href="#coming-later">Coming later</a>.</p>

<h2>What Couchbox does today</h2>

<div class="cards">

<section class="card">
<h3>Home and tiles</h3>
<ul>
<li>The Home tiles are, in order: Store, Retro Games and Settings. Settings is always last.</li>
<li>Retro Games shows up on PCs, after you install it from the Store.</li>
<li>Back, Esc or B goes back one level.</li>
</ul>
</section>

<section class="card">
<h3>Remote, keyboard, mouse, controller</h3>
<ul>
<li>Keyboard: arrow keys, Enter and Esc.</li>
<li>Xbox-style controller: d-pad or left stick, A and B.</li>
<li>Mouse: move to show the pointer, left click to select, right click for Back, middle click for Home, wheel to scroll.</li>
<li>Bluetooth pairing in Settings for controllers, keyboards, mice, remotes, headphones and speakers. An NVIDIA Shield remote works as a Bluetooth remote.</li>
<li>Couchbox does not control the TV over HDMI-CEC, so your TV's own remote does nothing.</li>
</ul>
</section>

<section class="card">
<h3>Retro Games</h3>
<ul>
<li>Plays NES and SNES games.</li>
<li>.zip and .7z games play as they are (one game per archive).</li>
<li>Box art, search, filter chips for each system, and a list or tile view.</li>
<li>Saves and resumes automatically.</li>
<li>Sound goes to the TV over HDMI by default.</li>
<li>A button combo lets you leave a game.</li>
<li>You supply your own game files, in a ROMs folder on a USB stick or a network folder.</li>
</ul>
</section>

<section class="card">
<h3>Games library</h3>
<ul>
<li>A tidy-up tool, inside Retro Games, behind the PIN.</li>
<li>It sorts your game files into folder styles.</li>
<li>It always shows a preview first, and nothing moves until you say yes.</li>
<li>Nothing is deleted, and every tidy-up can be undone.</li>
<li>Saves and box art move with their game.</li>
</ul>
</section>

<section class="card">
<h3>Store</h3>
<ul>
<li>Retro Games: about 1 GB to download and about 3 GB of free space. It asks for the PIN. If anything goes wrong, nothing is kept. Remove keeps your game files and saves.</li>
<li>Tailscale: an optional app for reaching the box from your own devices when you are away from home. It stays off until you sign in on the TV.</li>
</ul>
</section>

<section class="card">
<h3>Network</h3>
<ul>
<li>Set up Wi-Fi on the TV with an on-screen keyboard.</li>
<li>Choose Automatic or Manual IP settings for each connection. Manual settings have a 60-second safety net: if you do not confirm, the box goes back.</li>
<li>Network folders let you use a folder on a NAS or another computer.</li>
<li>Web settings is an optional page on your home network, so you can use a real keyboard and mouse. It is off by default.</li>
</ul>
</section>

<section class="card">
<h3>Looks</h3>
<ul>
<li>Pick a Home background picture, or let it rotate.</li>
<li>NASA space pictures and Wikimedia Commons work right away. You can also use your own pictures from a network folder.</li>
<li>Choose themes and how often the picture changes.</li>
<li>Box art settings are in Settings.</li>
</ul>
</section>

<section class="card">
<h3>Updates</h3>
<ul>
<li>The new version goes into a spare slot and the box restarts into it. If it does not come up healthy, the box goes back to the previous version by itself.</li>
<li>It checks overnight, around 3 AM. It skips the night if a keyboard or controller was used in the last 30 minutes.</li>
<li>In Settings, Updates has Check for updates and Update now.</li>
<li>After an update, "What's new" notes show on the TV.</li>
</ul>
</section>

<section class="card">
<h3>Graphics</h3>
<ul>
<li>On PCs with Intel graphics, Couchbox draws with the graphics chip automatically.</li>
<li>If the picture does not appear, it goes back to software drawing by itself.</li>
</ul>
</section>

<section class="card">
<h3>Privacy and help</h3>
<ul>
<li>Help improve Couchbox is opt-in and off by default. While it is off, the box makes no connection for it at all. Your choices are No thanks, Share anonymously and Stop sharing.</li>
<li>Diagnostic mode: remote help is off by default. You can turn it on for 2, 12 or 24 hours. A banner shows on every screen while it is on.</li>
</ul>
</section>

<section class="card">
<h3>Install to this PC</h3>
<ul>
<li>On a PC, you can install from the USB stick onto the internal drive.</li>
</ul>
</section>

<section class="card">
<h3>Check your PC</h3>
<ul>
<li>A quick guess about your Windows PC, made in your browser from what it shares, on the <a href="/how-will-it-run/">How will it run?</a> page.</li>
<li>An exact check from a dxdiag file you choose. It is read in your browser and nothing is sent anywhere.</li>
<li>Every answer says "Tested on real hardware" or "Estimated", so you can see how far to trust it.</li>
</ul>
</section>

</div>

<h2>A look at the screens</h2>

<div class="shots">
<figure class="shot">
<img src="/img/store.webp" width="1280" height="800" alt="The Couchbox Store, with Retro Games and Tailscale." loading="lazy">
<figcaption>The Store has Retro Games and Tailscale.</figcaption>
</figure>
<figure class="shot">
<img src="/img/settings.webp" width="1280" height="800" alt="The Settings screen, a grid of tiles such as Status, Updates and Network." loading="lazy">
<figcaption>Settings has these tiles: Status, Updates, Network, Network folders, Bluetooth, Controls, Retro Games, Box art, Background, Help improve Couchbox, Parental PIN, Diagnostic mode and Web settings.</figcaption>
</figure>
<figure class="shot">
<img src="/img/pin.webp" width="1280" height="800" alt="A PIN pad asking for the 4-digit PIN before Settings opens." loading="lazy">
<figcaption>Settings is protected by a 4-digit parental PIN.</figcaption>
</figure>
<figure class="shot">
<img src="/img/status.webp" width="1280" height="800" alt="The Status page, a plain-text hardware report." loading="lazy">
<figcaption>Status is a plain-text report about your hardware: graphics chip and driver, video path, HDMI sound, controllers, network and kernel. A "What this box can run" page says which game systems should run, might run or are too heavy for your kind of machine. There is also a "Play test sound" button.</figcaption>
</figure>
</div>

<section class="later" aria-labelledby="coming-later">
<h2 id="coming-later">Coming later</h2>
<p>These are planned or being worked on. They aren't in Couchbox yet, and there are no dates.</p>
<ul class="cards">
<li class="card card-later"><span class="label-later">Not yet</span><h3>MAME arcade games</h3></li>
<li class="card card-later"><span class="label-later">Not yet</span><h3>Steam games</h3><p>PC only. An early plan.</p></li>
<li class="card card-later"><span class="label-later">Not yet</span><h3>A Media tile</h3><p>This tile will allow you to reference your Radarr, Sonarr and Lidarr instances and monitor their status and activities.</p></li>
<li class="card card-later"><span class="label-later">Not yet</span><h3>A controller map</h3><p>Pick buttons for each game system. Being built now.</p></li>
</ul>
</section>

</div>
