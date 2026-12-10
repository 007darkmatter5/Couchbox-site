import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as F from './fixtures.mjs';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const C = require('../../wwwroot/js/hwcheck.js');
const ratings = JSON.parse(readFileSync(path.join(here, '../../wwwroot/data/hardware-ratings.json'), 'utf8'));

const parse = (text) => C.parseDxdiag(text);
const ok = (text) => { const r = parse(text); assert.equal(r.ok, true, JSON.stringify(r)); return r; };
const rate2 = (text) => C.rate(ok(text).profile, ratings, { level: 2 });
const card = (res, id) => res.cards.find((c) => c.id === id);
const all = (res) => JSON.stringify(res);
const strings = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);
const guess = (renderer, extra = {}) => C.guessFromBrowser({ renderer, vendor: '', threads: 14, deviceMemory: 8, screenW: 1920, screenH: 1080, dpr: 1, ...extra });
const rate1 = (renderer, extra) => C.rate(guess(renderer, extra), ratings, { level: 1 });

/* ---------------- decodeBytes ---------------- */

test('decode: UTF-16 LE with BOM, UTF-16 BE with BOM, UTF-8 with and without BOM', () => {
  const t = F.geekomLike();
  for (const [bytes, enc] of [[F.utf16le(t), 'utf-16le'], [F.utf16be(t), 'utf-16be'], [F.utf8(t, true), 'utf-8'], [F.utf8(t), 'utf-8']]) {
    const d = C.decodeBytes(bytes);
    assert.equal(d.error, undefined);
    assert.equal(d.encoding, enc);
    assert.equal(d.text, t.replace(/\r\n/g, '\n'));
    assert.ok(!d.text.startsWith('\uFEFF'));
    assert.ok(!d.text.includes('\r'));
    ok(d.text);
  }
});

test('decode: UTF-16 without a BOM is detected', () => {
  const t = F.geekomLike();
  assert.equal(C.decodeBytes(F.utf16le(t, false)).encoding, 'utf-16le');
  assert.equal(C.decodeBytes(F.utf16be(t, false)).encoding, 'utf-16be');
  ok(C.decodeBytes(F.utf16le(t, false)).text);
});

test('decode: Windows-1252 with 0xAE and an accented field; falls back from UTF-8', () => {
  const t = F.geekomLike({ cpu: 'Intel\u00AE Core\u2122 i5-12400 (12 CPUs), ~2.5GHz', userName: 'J\u00FCrgen-T\u00EBst' });
  const bytes = F.cp1252(t);
  assert.ok(bytes.includes(0xAE) && bytes.includes(0x99));
  const d = C.decodeBytes(bytes);
  assert.equal(d.encoding, 'windows-1252');
  assert.ok(d.text.includes('\u00AE') && d.text.includes('J\u00FCrgen'));
  const r = ok(d.text);
  assert.equal(r.profile.cpu.name, 'Intel Core i5-12400');
  assert.ok(!JSON.stringify(r.profile).includes('rgen'));
});

test('decode: CRLF and lone CR become LF', () => {
  assert.equal(C.decodeBytes(F.utf8('a\r\nb\rc\n')).text, 'a\nb\nc\n');
});

test('decode: empty, too big, and binary files give clear errors', () => {
  assert.equal(C.decodeBytes(new Uint8Array(0)).error, 'empty');
  const big = C.decodeBytes(new Uint8Array(C.MAX_BYTES + 1).fill(65));
  assert.equal(big.error, 'too-big');
  assert.match(big.message, /too big/);
  const png = Uint8Array.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 5, 0]);
  const p = C.decodeBytes(png);
  assert.equal(p.error, 'not-text');
  assert.match(p.message, /doesn't look like a dxdiag file/);
  const noise = Uint8Array.from({ length: 3000 }, (_, i) => (i * 37 + 11) % 251);
  assert.equal(C.decodeBytes(noise).error, 'not-text');
});

/* ---------------- parseDxdiag: the GEEKOM-like file ---------------- */

test('parse: GEEKOM-like file', () => {
  const r = ok(F.geekomLike());
  const p = r.profile;
  assert.equal(r.language, 'en');
  assert.equal(p.cpu.name, 'Intel Core Ultra 5 225H');
  assert.equal(p.cpu.threads, 14);
  assert.equal(p.cpu.ghz, 1.7);
  assert.equal(p.ramMb, 32768);
  assert.equal(p.firmware, 'uefi');
  assert.deepEqual(p.os, { name: 'Windows 11 Pro', build: '26100', bits: 64 });
  assert.equal(p.systemMaker, 'Examplia Computers');
  assert.equal(p.directx, 'DirectX 12');
  assert.equal(p.gpus.length, 1);
  const g = p.gpus[0];
  assert.equal(g.name, 'Intel Arc Graphics');
  assert.equal(g.vendorName, 'Intel');
  assert.equal(g.vendorId, '0x8086');
  assert.equal(g.deviceId, '0x7D51');
  assert.equal(g.integrated, true);
  assert.deepEqual(g.mode, { w: 3840, h: 2160, hz: 30, bits: 32 });
  assert.equal(g.driverVersion, '32.0.101.6130');
  assert.equal(g.driverDate, '11/3/2024');
  assert.equal(g.dedicatedMb, 128);
  assert.ok(r.dropped.lines > 10);
});

test('rate: GEEKOM-like file is tested for drawing, NES and hdmi; estimated for the rest', () => {
  const res = rate2(F.geekomLike());
  assert.equal(res.machine.tested, true);
  assert.equal(res.machine.testedId, 'geekom-it15');
  for (const id of ['drawing', 'hdmi']) assert.equal(card(res, id).label, 'tested', id);
  assert.equal(card(res, 'drawing').labelText, 'Tested on real hardware');
  for (const id of ['overall', 'boot', 'plex', 'retro', 'later']) assert.equal(card(res, id).label, 'estimated', id);
  const nes = res.games.well.find((g) => g.id === 'nes');
  assert.equal(nes.tested, true);
  for (const g of [...res.games.well, ...res.games.might, ...res.games.heavy]) if (g.id !== 'nes') assert.equal(g.tested, false, g.id);
  assert.match(card(res, 'hdmi').lines.join(' '), /3840 x 2160 at 30 Hz/);
  assert.ok(res.games.well.some((g) => g.id === 'snes'));
  assert.ok(res.games.might.some((g) => g.id === 'ps2'));
  assert.ok(res.games.heavy.some((g) => g.id === '3ds'));
  assert.match(card(res, 'plex').lines.join(' '), /Quick Sync/);
  assert.equal(res.level, 2);
  assert.equal(res.banner, '');
});

/* ---------------- dual GPU desktop ---------------- */

test('parse: dual GPU desktop (first value wins, Unknown is null)', () => {
  const p = ok(F.dualGpu()).profile;
  assert.equal(p.gpus.length, 2);
  const [n, i] = p.gpus;
  assert.equal(n.name, 'NVIDIA GeForce RTX 3060');
  assert.equal(n.driverVersion, '31.0.15.5222');
  assert.equal(n.integrated, false);
  assert.equal(n.dedicatedMb, 12113);
  assert.deepEqual(n.mode, { w: 3840, h: 2160, hz: 60, bits: 32 });
  assert.equal(i.name, 'Intel UHD Graphics 730');
  assert.equal(i.integrated, true);
  assert.equal(i.mode, null);
  assert.equal(p.cpu.threads, 12);
  assert.equal(p.ramMb, 65536);
});

test('rate: dual GPU desktop uses NVIDIA as best, mentions both, nothing tested', () => {
  const res = rate2(F.dualGpu());
  const text = all(res);
  assert.equal(res.machine.class, 'pc');
  assert.equal(res.machine.tested, false);
  assert.ok(res.cards.every((c) => c.label !== 'tested'));
  assert.ok(res.games.well.concat(res.games.might, res.games.heavy).every((g) => !g.tested));
  const overall = card(res, 'overall').lines.join('\n');
  assert.match(overall, /We rated the strongest graphics chip: NVIDIA GeForce RTX 3060/);
  assert.match(overall, /Also found: Intel UHD Graphics 730 \(built-in\)/);
  const plex = card(res, 'plex').lines.join('\n');
  assert.match(plex, /Quick Sync/);
  assert.match(plex, /NVENC/);
  assert.match(card(res, 'drawing').lines.join('\n'), /most likely draw with the Intel built-in graphics/);
  assert.match(card(res, 'hdmi').lines.join(' '), /3840 x 2160 at 60 Hz/);
  assert.ok(!/Tested on real hardware/.test(text));
});

test('rate: NVIDIA only (no Intel) gets the software-drawing caveat', () => {
  const res = rate2(F.dualGpu({ gpus: [F.RTX] }));
  assert.match(card(res, 'drawing').lines.join(' '), /draw with the processor/);
  assert.ok(res.games.notes.some((n) => /draws with the processor/.test(n)));
  assert.equal(card(res, 'drawing').status, 'maybe');
});

test('rate: similar machine (Core Ultra + Arc, different ids) is Estimated (similar to ...)', () => {
  const res = rate2(F.geekomLike({ gpus: [{ ...F.ARC, did: '0x7D55' }] }));
  assert.equal(res.machine.tested, false);
  assert.equal(res.machine.similar, true);
  assert.equal(card(res, 'drawing').label, 'estimated');
  assert.equal(card(res, 'drawing').labelText, 'Estimated (similar to the tested GEEKOM IT15)');
});

/* ---------------- other languages ---------------- */

for (const lang of ['de', 'fr', 'es']) {
  test('parse: ' + lang + '-labelled file', () => {
    const r = ok(F.dualGpu({ lang }));
    assert.equal(r.language, lang);
    assert.equal(r.profile.cpu.threads, 12);
    assert.equal(r.profile.ramMb, 65536);
    assert.equal(r.profile.firmware, 'uefi');
    assert.equal(r.profile.gpus.length, 2);
    assert.equal(r.profile.gpus[0].name, 'NVIDIA GeForce RTX 3060');
    assert.equal(r.profile.gpus[0].integrated, false);
    assert.equal(r.profile.gpus[1].integrated, true);
    assert.equal(r.profile.gpus[0].dedicatedMb, 12113);
    assert.equal(r.profile.gpus[0].driverVersion, '31.0.15.5222');
    assert.equal(r.profile.gpus[0].vendorId, '0x10DE');
  });
}

test('parse: unknown language works through the value patterns', () => {
  const r = ok(F.unknownLanguage());
  assert.equal(r.language, 'unknown');
  assert.equal(r.profile.cpu.threads, 8);
  assert.equal(r.profile.ramMb, 16384);
  assert.equal(r.profile.gpus.length, 2);
  assert.equal(r.profile.gpus[0].name, 'Fake Video Card A');
  assert.equal(r.profile.gpus[0].vendorId, '0x10DE');
  assert.equal(r.profile.gpus[0].deviceId, '0x2504');
  assert.deepEqual(r.profile.gpus[0].mode, { w: 3840, h: 2160, hz: 60, bits: 32 });
  assert.equal(r.profile.gpus[1].mode, null);
  assert.ok(!JSON.stringify(r.profile).includes('TESTPC'));
});

test('parse: dxdiag-shaped but unreadable gives the clear no-hardware message', () => {
  const lines = ['------------------', 'ngoQ jIj', '------------------', 'HIjwI: Qapla (8 CPUs), ~3.2GHz', 'rIQ: 16384MB RAM', '', '------------------', 'mIw Dap', '------------------', 'x: y', '', '------------------', 'QonoS', '------------------', 'a: b'];
  const r = parse(lines.join('\n'));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no-hardware');
  assert.match(r.message, /Windows set to English/);
});

test('parse: English file without any display adapter says what is missing', () => {
  const r = parse(F.dxdiag({ gpus: [] }));
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'no-hardware');
  assert.match(r.message, /graphics card/);
});

/* ---------------- junk ---------------- */

test('parse: junk is not a dxdiag file', () => {
  for (const t of ['', '   \n  ', 'hello world\nthis is not it', 'a: b\nc: d\n', '{"json": true}', '------\nTitle\n------\nProcessor: x (2 CPUs)\n']) {
    const r = parse(t);
    assert.equal(r.ok, false, t);
    assert.equal(r.reason, 'not-dxdiag', t);
    assert.match(r.message, /Save All Information/);
  }
  assert.equal(parse(undefined).ok, false);
});

test('parse: basic / virtual adapters only', () => {
  const basic = { name: 'Microsoft Basic Display Adapter', maker: 'Microsoft', ded: 0, shared: 0, mode: '1024 x 768 (32 bit) (60Hz)', vid: '0x1414', did: '0x008C' };
  const res = rate2(F.dxdiag({ gpus: [basic] }));
  assert.match(all(res), /basic or virtual one/);
  assert.equal(card(res, 'drawing').status, 'info');
  // basic adapter next to a real one is ignored
  const res2 = rate2(F.dxdiag({ gpus: [basic, F.ARC] }));
  assert.match(card(res2, 'overall').lines.join(' '), /Intel Arc Graphics/);
  assert.ok(!/Also found: Microsoft/.test(all(res2)));
});

/* ---------------- personal data ---------------- */

test('privacy: nothing personal survives into the profile, in every encoding and language', () => {
  const texts = [F.geekomLike(), F.dualGpu(), F.dualGpu({ lang: 'de' }), F.dualGpu({ lang: 'fr' }), F.unknownLanguage()];
  const forbidden = [F.FAKE.machine, F.FAKE.user, F.FAKE.guid, F.FAKE.guid.slice(1, -1), F.FAKE.ip, 'C:\\', '\\', F.FAKE.biosVersion, F.FAKE.serial, F.FAKE.mail, 'example.invalid', 'Users', 'AppData', 'WINDOWS', 'fakedrv', 'Enum'];
  for (const t of texts) {
    const r = ok(t);
    const json = JSON.stringify(r.profile);
    for (const f of forbidden) assert.ok(!json.includes(f), 'profile leaked ' + f);
    const res = C.rate(r.profile, ratings, { level: 2 });
    const out = strings(res).join('\n');
    for (const f of forbidden) assert.ok(!out.includes(f), 'result leaked ' + f);
    assert.ok(r.dropped.lines > 0);
  }
});

test('privacy: dropped values are not even in "detected"; counts only', () => {
  const r = ok(F.geekomLike());
  const rows = C.describeProfile(r.profile);
  assert.ok(rows.length > 10);
  assert.ok(rows.every((x) => typeof x.label === 'string' && typeof x.value === 'string'));
  assert.ok(!JSON.stringify(rows).includes('TESTPC'));
});

test('privacy: profile has exactly the allowed keys (deep walk)', () => {
  for (const t of [F.geekomLike(), F.dualGpu(), F.unknownLanguage()]) {
    const p = ok(t).profile;
    assert.deepEqual(C.checkAllowed(p), []);
    assert.deepEqual(Object.keys(p).sort(), ['cpu', 'directx', 'firmware', 'gpus', 'os', 'ramMb', 'systemMaker', 'systemModel']);
    for (const g of p.gpus) {
      for (const k of Object.keys(g)) assert.ok(k in C.ALLOWED_FIELDS.gpus[0], k);
      if (g.mode) assert.deepEqual(Object.keys(g.mode).sort(), ['bits', 'h', 'hz', 'w']);
    }
  }
  // a future field would be caught
  const p = ok(F.geekomLike()).profile;
  p.machineName = 'x';
  assert.deepEqual(C.checkAllowed(p), ['profile.machineName is not allowed']);
  const q = ok(F.geekomLike()).profile;
  q.gpus[0].extra = 1;
  assert.equal(C.checkAllowed(q).length, 1);
});

test('privacy: values that look like paths, emails, IPs or GUIDs are dropped; strings are cut at 120', () => {
  const t = F.geekomLike({ maker: F.FAKE.mail, model: 'Model ' + F.FAKE.ip, os: 'Windows 11 Pro 64-bit (10.0, Build 26100)' });
  const p = ok(t).profile;
  assert.equal(p.systemMaker, null);
  assert.equal(p.systemModel, null);
  const long = F.geekomLike({ model: 'M'.repeat(300) });
  assert.equal(ok(long).profile.systemModel.length, 120);
  const guidModel = F.geekomLike({ model: F.FAKE.guid });
  assert.equal(ok(guidModel).profile.systemModel, null);
  const pathMaker = F.geekomLike({ maker: F.FAKE.winDir });
  assert.equal(ok(pathMaker).profile.systemMaker, null);
  // a model name equal to the machine name is dropped too
  assert.equal(ok(F.geekomLike({ model: F.FAKE.machine })).profile.systemModel, null);
});

/* ---------------- parseRenderer ---------------- */

test('parseRenderer: Chromium ANGLE strings', () => {
  let r = C.parseRenderer('ANGLE (Intel, Intel(R) Arc(TM) 140T GPU (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)', 'Google Inc. (Intel)');
  assert.equal(r.vendorName, 'Intel'); assert.equal(r.deviceId, '7D51'); assert.equal(r.integrated, true); assert.equal(r.hidden, false);
  assert.match(r.name, /Arc 140T/);
  r = C.parseRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 (0x00002504) Direct3D11 vs_5_0 ps_5_0, D3D11)', '');
  assert.equal(r.vendorName, 'NVIDIA'); assert.equal(r.deviceId, '2504'); assert.equal(r.integrated, false); assert.equal(r.name, 'NVIDIA GeForce RTX 3060');
  r = C.parseRenderer('ANGLE (AMD, AMD Radeon(TM) Graphics (0x000015BF) Direct3D11 vs_5_0 ps_5_0, D3D11)', '');
  assert.equal(r.vendorName, 'AMD'); assert.equal(r.deviceId, '15BF'); assert.equal(r.integrated, true);
});

test('parseRenderer: Firefox, Apple, software and hidden', () => {
  let r = C.parseRenderer('NVIDIA GeForce RTX 3060/PCIe/SSE2', '');
  assert.equal(r.vendorName, 'NVIDIA'); assert.equal(r.name, 'NVIDIA GeForce RTX 3060'); assert.equal(r.integrated, false);
  r = C.parseRenderer('Intel(R) UHD Graphics 730', ''); assert.equal(r.vendorName, 'Intel'); assert.equal(r.integrated, true);
  r = C.parseRenderer('Intel(R) HD Graphics', ''); assert.equal(r.vendorName, 'Intel'); assert.equal(r.hidden, false);
  for (const s of ['Apple M2', 'Apple GPU']) { r = C.parseRenderer(s, ''); assert.equal(r.apple, true); assert.equal(r.hidden, false); }
  for (const s of ['Google SwiftShader', 'llvmpipe (LLVM 15.0.7, 256 bits)', 'Microsoft Basic Render Driver', 'Mesa']) {
    r = C.parseRenderer(s, ''); assert.equal(r.software, true, s);
  }
  for (const s of ['', 'Mozilla', 'WebKit WebGL', 'Google Inc.', undefined, null]) {
    r = C.parseRenderer(s, ''); assert.equal(r.hidden, true, String(s));
  }
});

/* ---------------- Level 1 ---------------- */

test('level 1: never tested, always estimated, even for the GEEKOM chip', () => {
  const res = rate1('ANGLE (Intel, Intel(R) Arc(TM) 140T GPU (0x00007D51) Direct3D11 vs_5_0 ps_5_0, D3D11)', { threads: 14 });
  assert.equal(res.level, 1);
  assert.equal(res.machine.tested, false);
  assert.ok(res.cards.every((c) => c.label === 'estimated'));
  assert.ok(res.games.well.concat(res.games.might, res.games.heavy).every((g) => !g.tested));
  assert.equal(res.banner, ratings.text.levelOneBanner);
  assert.ok(!/Tested on real hardware/.test(all(res)));
  assert.equal(res.machine.similar, true);
  assert.equal(card(res, 'drawing').status, 'good');
  assert.match(card(res, 'hdmi').lines.join(' '), /1920 x 1080/);
});

test('level 1: hidden graphics chip is said so and nothing is guessed', () => {
  const res = rate1('', { threads: 8, deviceMemory: 8 });
  assert.match(card(res, 'overall').lines.join(' '), /Your browser hides your graphics chip's name\. Use the exact check below\./);
  assert.equal(res.machine.class, 'unknown');
  assert.equal(card(res, 'drawing').status, 'info');
  assert.match(card(res, 'plex').lines.join(' '), /plenty of threads/);
  assert.ok(!/Intel|NVIDIA|AMD/.test(card(res, 'drawing').lines.join(' ').replace(/Intel graphics/g, '')));
  assert.ok(res.cards.every((c) => c.label === 'estimated'));
  assert.ok(res.detected.some((d) => /hidden/.test(d.value)));
});

test('level 1: memory is capped as "8 GB or more"', () => {
  const res = rate1('Intel(R) UHD Graphics 730', { deviceMemory: 8 });
  assert.ok(res.detected.some((d) => d.value === '8 GB or more'));
  assert.match(card(res, 'overall').lines.join(' '), /8 GB or more/);
});

test('level 1: Apple and ARM say x86_64 PCs and Raspberry Pi only', () => {
  for (const s of ['Apple M2', 'ANGLE (Qualcomm, Adreno (TM) 690 (0x36334330) Direct3D11 vs_5_0 ps_5_0, D3D11)']) {
    const res = rate1(s);
    assert.match(all(res), /x86_64 PCs and Raspberry Pi only/);
    assert.equal(card(res, 'boot').status, 'bad');
    assert.equal(res.games.well.length, 0);
    assert.ok(!card(res, 'plex'));
  }
});

test('level 1: software renderer is treated like hidden', () => {
  const res = rate1('Google SwiftShader');
  assert.equal(res.machine.class, 'unknown');
  assert.match(all(res), /drawing in software/);
});

/* ---------------- ratings data ---------------- */

test('ratings: ids are unique and every gamesByClass id exists in systems', () => {
  const ids = ratings.systems.map((s) => s.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const [cls, t] of Object.entries(ratings.gamesByClass)) {
    for (const k of ['well', 'might', 'heavy']) for (const id of t[k]) assert.ok(ids.includes(id), cls + ' ' + k + ' ' + id);
    for (const id of Object.keys(t.notes || {})) assert.ok(ids.includes(id), cls + ' note ' + id);
    const flat = [...t.well, ...t.might, ...t.heavy];
    assert.equal(new Set(flat).size, flat.length, cls + ' has a system twice');
  }
  for (const t of ratings.tested) assert.ok(t.testedItems.every((i) => ['drawing', 'hdmi', 'retro:nes'].includes(i)));
});

test('ratings: other machines are never "tested"', () => {
  for (const t of [F.dualGpu(), F.dxdiag({ gpus: [F.UHD] }), F.dxdiag({ cpu: 'Intel(R) Core(TM) Ultra 7 155H (22 CPUs), ~1.4GHz', gpus: [{ ...F.ARC, did: '0x7D55' }] }), F.dxdiag({ cpu: 'Intel(R) Core(TM) Ultra 5 225H (14 CPUs), ~1.7GHz', gpus: [F.UHD] })]) {
    const res = rate2(t);
    assert.ok(res.cards.every((c) => c.label !== 'tested'), 'a card says tested');
    assert.equal(res.machine.tested, false);
  }
});

test('ratings: the GEEKOM CPU alone (other graphics) is not tested', () => {
  const res = rate2(F.dxdiag({ cpu: 'Intel(R) Core(TM) Ultra 5 225H (14 CPUs), ~1.7GHz', gpus: [F.RTX] }));
  assert.ok(res.cards.every((c) => c.label !== 'tested'));
});

test('weak PC rule: few threads or little memory moves mid and heavy systems down one step', () => {
  const normal = rate2(F.dxdiag({ gpus: [F.UHD] }));
  assert.ok(normal.games.well.some((g) => g.id === 'n64'));
  for (const o of [{ cpu: 'Intel(R) Celeron(R) N4020 CPU @ 1.10GHz (2 CPUs), ~1.1GHz' }, { ram: 2048 }]) {
    const res = rate2(F.dxdiag({ gpus: [F.UHD], ...o }));
    assert.ok(!res.games.well.some((g) => g.id === 'n64'), 'n64 should have moved');
    assert.ok(res.games.might.some((g) => g.id === 'n64'));
    assert.ok(res.games.well.some((g) => g.id === 'nes'));
    assert.ok(res.games.heavy.some((g) => g.id === 'wii'));
    assert.ok(res.games.heavy.some((g) => g.id === 'ps2'));
    assert.ok(res.games.notes.includes(ratings.rules.weakPc.text));
  }
  assert.ok(rate2(F.dxdiag({ gpus: [F.UHD], ram: 4096 })).games.well.some((g) => g.id === 'n64'));
  assert.match(card(rate2(F.dxdiag({ gpus: [F.UHD], ram: 2048 })), 'plex').lines.join(' ') + '', /Plex/);
});

test('plex CPU sentence follows thread count', () => {
  const sentence = (cpu) => card(rate2(F.dxdiag({ gpus: [F.UHD], cpu })), 'plex').lines.join(' ');
  assert.match(sentence('X (12 CPUs), ~3GHz'), /plenty of threads/);
  assert.match(sentence('X (4 CPUs), ~3GHz'), /some software transcoding/);
  assert.match(sentence('X (2 CPUs), ~3GHz'), /processor is small/);
});

test('ARM Windows PC and virtual machine', () => {
  const arm = rate2(F.dxdiag({ cpu: 'Snapdragon(R) X Elite - X1E78100 - Qualcomm(R) Oryon(TM) CPU (12 CPUs), ~3.4GHz', gpus: [{ name: 'Qualcomm(R) Adreno(TM) X1-85 GPU', maker: 'Qualcomm', ded: 128, shared: 8000, mode: '1920 x 1080 (32 bit) (60Hz)', vid: '0x5143', did: '0x0001' }] }));
  assert.equal(arm.machine.class, 'arm');
  assert.match(all(arm), /x86_64 PCs and Raspberry Pi only/);
  assert.equal(card(arm, 'boot').status, 'bad');
  const vm = rate2(F.dxdiag({ maker: 'VMware, Inc.', model: 'VMware Virtual Platform', gpus: [{ name: 'VMware SVGA 3D', maker: 'VMware', ded: 128, shared: 0, mode: '1280 x 800 (32 bit) (60Hz)', vid: '0x15AD', did: '0x0405' }] }));
  assert.equal(vm.machine.class, 'vm');
  assert.match(card(vm, 'plex').lines.join(' '), /virtual machine/);
  assert.ok(vm.games.well.some((g) => g.id === 'nes'));
  assert.ok(vm.games.heavy.some((g) => g.id === 'psx'));
  assert.ok(vm.cards.every((c) => c.label !== 'tested'));
});

test('boot card: legacy BIOS and unknown firmware', () => {
  const leg = rate2(F.dxdiag({ gpus: [F.UHD], firmware: 'BIOS' }));
  assert.equal(card(leg, 'boot').status, 'maybe');
  assert.match(card(leg, 'boot').lines.join(' '), /old BIOS mode/);
  assert.equal(ok(F.dxdiag({ gpus: [F.UHD], firmware: 'BIOS' })).profile.firmware, 'legacy');
});

test('result shape: seven cards in order, plain strings only', () => {
  const res = rate2(F.dualGpu());
  assert.deepEqual(res.cards.map((c) => c.id), ['overall', 'drawing', 'boot', 'plex', 'retro', 'hdmi', 'later']);
  for (const c of res.cards) {
    assert.ok(['good', 'maybe', 'bad', 'info', 'later'].includes(c.status));
    assert.ok(['tested', 'estimated'].includes(c.label));
    assert.ok(c.lines.length > 0 && c.lines.every((l) => typeof l === 'string' && !/%\w+%/.test(l)));
  }
  assert.ok(!/%\w+%/.test(all(res)), 'a placeholder was left in the text');
  assert.ok(strings(res).every((x) => !/[<>]/.test(x)), 'no markup characters in rating text');
});
