import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('../../wwwroot/js/hwcheck.js');
const ratings = JSON.parse(fs.readFileSync(new URL('../../wwwroot/data/hardware-ratings.json', import.meta.url), 'utf8'));

// ---- synthetic fixtures (made-up values only) ----
const linux = (o = {}) => [
  'Couchbox hardware profile 1',
  'Architecture: ' + (o.arch || 'x86_64'),
  'NAME: ' + (o.os || 'Ubuntu'),
  'VERSION: 24.04.1 LTS (Noble Numbat)',
  'Firmware: ' + (o.fw || 'UEFI'),
  '== Processor ==',
  'Architecture:                            x86_64',
  'CPU(s):                                  ' + (o.threads || 12),
  'Model name:                              ' + (o.cpu || '12th Gen Intel(R) Core(TM) i5-12400'),
  ...(o.hypervisor ? ['Hypervisor vendor:                       KVM'] : []),
  'Flags:                                   fpu vme de pse',
  '== Memory ==',
  '               total        used        free      shared  buff/cache   available',
  'Mem:           ' + (o.mem || 16384) + '        1000        2000         100        1000       3000',
  'Swap:              0           0           0',
  '== Graphics ==',
  ...(o.gpus || [['0x8086', '0x7d51']]).map((g, i) => 'PCI 0000:00:0' + (i + 2) + '.0: vendor=' + g[0] + ' device=' + g[1]),
  '== Display ==',
  ...(o.mode ? [o.mode] : []),
  ''
].join('\n');

const macApple = `Hardware:

    Hardware Overview:

      Model Name: Mac mini
      Model Identifier: Macmini9,1
      Chip: Apple M1
      Total Number of Cores: 8 (4 performance and 4 efficiency)
      Memory: 16 GB
      Serial Number (system): SYNTHSERIAL01
      Hardware UUID: 11111111-2222-3333-4444-555555555555
      Provisioning UDID: 11111111-2222-3333-4444-555555555555

Graphics/Displays:

    Apple M1:

      Chipset Model: Apple M1
      Type: GPU
      Bus: Built-In
      Vendor: Apple (0x106b)
`;

const macIntel = `Hardware:

    Hardware Overview:

      Model Name: MacBook Pro
      Model Identifier: MacBookPro15,1
      Processor Name: 6-Core Intel Core i7
      Processor Speed: 2.6 GHz
      Total Number of Cores: 6
      Memory: 16 GB
      Serial Number (system): SYNTHSERIAL02
      Hardware UUID: 11111111-2222-3333-4444-555555555555

Graphics/Displays:

    Intel UHD Graphics 630:

      Chipset Model: Intel UHD Graphics 630
      Type: GPU
      Bus: Built-In
      Vendor: Intel

    Radeon Pro 555X:

      Chipset Model: Radeon Pro 555X
      Type: GPU
      Bus: PCIe
      VRAM (Total): 4 GB
      Vendor: AMD (0x1002)
`;

test('detect: linux marker, mac report, otherwise dxdiag', () => {
  assert.equal(C.detectProfileKind(linux()), 'linux');
  assert.equal(C.detectProfileKind(macApple), 'mac');
  assert.equal(C.detectProfileKind('hello'), null);
});

test('linux: parses cpu, threads, memory, os, firmware, gpus and display mode', () => {
  const r = C.parseProfileFile(linux({ mode: '3840x2160' }));
  assert.equal(r.ok, true); assert.equal(r.kind, 'linux');
  const p = r.profile;
  assert.equal(p.cpu.name, '12th Gen Intel Core i5-12400');
  assert.equal(p.cpu.threads, 12);
  assert.equal(p.ramMb, 16384);
  assert.equal(p.firmware, 'uefi');
  assert.equal(p.os.name, 'Ubuntu 24.04.1 LTS (Noble Numbat)');
  assert.equal(p.gpus.length, 1);
  assert.equal(p.gpus[0].vendorName, 'Intel');
  assert.equal(p.gpus[0].deviceId, '0x7D51');
  assert.deepEqual([p.gpus[0].mode.w, p.gpus[0].mode.h], [3840, 2160]);
});

test('linux: two graphics chips, hypervisor means virtual machine', () => {
  const r = C.parseProfileFile(linux({ gpus: [['0x10de', '0x2504'], ['0x8086', '0x4692']], hypervisor: true }));
  assert.equal(r.profile.gpus.length, 2);
  assert.equal(r.profile.gpus[0].vendorName, 'NVIDIA');
  const res = C.rate(r.profile, ratings, { level: 2 });
  assert.equal(res.machine.class, 'vm');
});

test('linux: a GEEKOM-like Linux file is rated but the source is linux (page shows Estimated)', () => {
  const r = C.parseProfileFile(linux({ cpu: 'Intel(R) Core(TM) Ultra 5 225H', threads: 14, mem: 32768 }));
  assert.equal(r.profile.source, 'linux');
  const res = C.rate(r.profile, ratings, { level: 2 });
  assert.equal(res.machine.class, 'pc');
});

test('linux: CRLF line endings and a UTF-8 BOM are fine', () => {
  const bytes = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from(linux().replace(/\n/g, '\r\n'))]);
  const dec = C.decodeBytes(new Uint8Array(bytes));
  const r = C.parseProfileFile(dec.text);
  assert.equal(r.ok, true); assert.equal(r.profile.cpu.threads, 12);
});

test('linux: file with the marker but no hardware gives a clear message', () => {
  const r = C.parseProfileFile('Couchbox hardware profile 1\n');
  assert.equal(r.ok, false);
});

test('mac: Apple silicon is reported as a Mac with an Apple chip', () => {
  const r = C.parseProfileFile(macApple);
  assert.equal(r.ok, true); assert.equal(r.kind, 'mac');
  assert.equal(r.profile.appleSilicon, true);
  const res = C.rate(r.profile, ratings, { level: 2 });
  assert.equal(res.summary.headline, "Couchbox can't run on Apple-chip Macs.");
  assert.equal(res.machine.class, 'mac');
});

test('mac: Intel Mac is rated and stays Estimated; serial and UUID are dropped', () => {
  const r = C.parseProfileFile(macIntel);
  assert.equal(r.ok, true);
  assert.equal(r.profile.cpu.name, '6-Core Intel Core i7');
  assert.equal(r.profile.ramMb, 16384);
  assert.equal(r.profile.gpus.length, 2);
  const s = JSON.stringify(r.profile);
  for (const bad of ['SYNTHSERIAL', '11111111', 'MacBookPro15,1']) assert.equal(s.includes(bad), false, bad);
  const res = C.rate(r.profile, ratings, { level: 2 });
  assert.equal(res.machine.class, 'pc');
  assert.equal(res.machine.tested, false);
});

test('mac: Apple silicon serial and UUID are dropped too', () => {
  const s = JSON.stringify(C.parseProfileFile(macApple).profile);
  for (const bad of ['SYNTHSERIAL', '11111111']) assert.equal(s.includes(bad), false, bad);
});

test('raspberry pi: pi4 and pi5 use their own game lists, never tested', () => {
  for (const pi of ['pi4', 'pi5']) {
    const res = C.rate({ pi, cpu: { name: pi }, gpus: [], os: {} }, ratings, { level: 2 });
    assert.equal(res.machine.class, pi);
    assert.equal(res.machine.tested, false);
    const ids = (k) => res.games[k].map((g) => g.id).sort().join(',');
    assert.equal(ids('well'), ratings.gamesByClass[pi].well.slice().sort().join(','), pi + ' well');
    assert.equal(ids('heavy'), ratings.gamesByClass[pi].heavy.slice().sort().join(','), pi + ' heavy');
  }
});

test('pick my parts: always estimated, even for Core Ultra + Intel Arc', () => {
  const cpu = ratings.picker.cpu.find((c) => c.id === 'intel-ultra');
  const gpu = ratings.picker.gpu.find((g) => g.id === 'intel-arc');
  const res = C.rate({ estimateOnly: true, cpu: { name: cpu.match, threads: cpu.threads }, ramMb: 32768, gpus: [{ name: gpu.name, vendorName: gpu.vendorName, integrated: gpu.integrated }], os: {} }, ratings, { level: 2 });
  assert.equal(res.machine.tested, false);
});

test('picker lists in the ratings file are well formed', () => {
  assert.ok(ratings.picker.cpu.length >= 3 && ratings.picker.gpu.length >= 4 && ratings.picker.ram.length >= 3);
  const ids = ratings.picker.cpu.map((c) => c.id).concat(ratings.picker.gpu.map((g) => g.id));
  assert.equal(new Set(ids).size, ids.length);
});

test('linux: a Raspberry Pi board line makes it a Pi result', () => {
  const t = linux({ arch: 'aarch64' }).replace('Firmware:', 'Board: Raspberry Pi 5 Model B Rev 1.0\nFirmware:');
  const r = C.parseProfileFile(t);
  assert.equal(r.profile.pi, 'pi5');
  const res = C.rate(r.profile, ratings, { level: 2 });
  assert.equal(res.machine.class, 'pi5');
  assert.equal(res.machine.tested, false);
});
