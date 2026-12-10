// SYNTHETIC dxdiag fixtures. Every name, id and number here is made up.
// Built as text at test time (no binary files are committed).
// Values that look like private data (an IP address, a GUID) are put together from
// pieces on purpose, so the repo never contains a whole one.

export const FAKE = {
  machine: 'TESTPC-0001',
  user: 'testuser',
  guid: '{' + ['0badf00d', 'cafe', 'f00d', 'beef', '0123456789ab'].join('-') + '}',
  ip: ['203', '0', '113', '77'].join('.'),
  biosVersion: 'ZZ99.77.55',
  serial: 'SN-FAKE-12345',
  winDir: 'C:' + '\\' + 'WINDOWS',
  userPath: 'C:' + '\\' + 'Users' + '\\' + 'testuser' + '\\' + 'AppData',
  mail: 'testuser' + '@' + 'example.invalid',
};

const L = {
  en: {
    titles: ['System Information', 'Display Devices', 'Sound Devices', 'DxDiag Notes'],
    sys: { report: 'Time of this report', machine: 'Machine name', machineId: 'Machine Id', os: 'Operating System', lang: 'Language', maker: 'System Manufacturer', model: 'System Model', bios: 'BIOS', cpu: 'Processor', mem: 'Memory', avail: 'Available OS Memory', dx: 'DirectX Version', winDir: 'Windows Dir', user: 'User Name' },
    dsp: { card: 'Card name', maker: 'Manufacturer', chip: 'Chip type', key: 'Device Key', dmem: 'Display Memory', ded: 'Dedicated Memory', shared: 'Shared Memory', mode: 'Current Mode', out: 'Output Type', drvName: 'Driver Name', drvVer: 'Driver Version', drvModel: 'Driver Model', hybrid: 'Hybrid Graphics GPU', drvDate: 'Driver Date/Size', vid: 'Vendor ID', did: 'Device ID' },
    unknown: 'Unknown',
  },
  de: {
    titles: ['Systeminformationen', 'Anzeigegeräte', 'Audiogeräte', 'DxDiag-Hinweise'],
    sys: { report: 'Zeitpunkt dieses Berichts', machine: 'Computername', machineId: 'Computer-ID', os: 'Betriebssystem', lang: 'Sprache', maker: 'Systemhersteller', model: 'Systemmodell', bios: 'BIOS', cpu: 'Prozessor', mem: 'Arbeitsspeicher', avail: 'Verfügbarer Arbeitsspeicher', dx: 'DirectX-Version', winDir: 'Windows-Verzeichnis', user: 'Benutzername' },
    dsp: { card: 'Kartenname', maker: 'Hersteller', chip: 'Chiptyp', key: 'Gerätekey', dmem: 'Anzeigespeicher (VRAM)', ded: 'Dedizierter Speicher', shared: 'Gemeinsamer Speicher', mode: 'Aktueller Modus', out: 'Ausgabetyp', drvName: 'Treibername', drvVer: 'Treiberversion', drvModel: 'Treibermodell', hybrid: 'Hybridgrafik-GPU', drvDate: 'Treiberdatum/-größe', vid: 'Hersteller-ID', did: 'Geräte-ID' },
    unknown: 'Unbekannt',
  },
  fr: {
    titles: ['Informations système', "Périphériques d'affichage", 'Périphériques audio', 'Notes DxDiag'],
    sys: { report: 'Heure de ce rapport', machine: "Nom de l'ordinateur", machineId: 'ID de la machine', os: "Système d'exploitation", lang: 'Langue', maker: 'Fabricant du système', model: 'Modèle du système', bios: 'BIOS', cpu: 'Processeur', mem: 'Mémoire', avail: "Mémoire disponible du système d'exploitation", dx: 'Version de DirectX', winDir: 'Répertoire Windows', user: "Nom d'utilisateur" },
    dsp: { card: 'Nom de la carte', maker: 'Fabricant', chip: 'Type de puce', key: "Clé de l'appareil", dmem: "Mémoire d'affichage", ded: 'Mémoire dédiée', shared: 'Mémoire partagée', mode: 'Mode actuel', out: 'Type de sortie', drvName: 'Nom du pilote', drvVer: 'Version du pilote', drvModel: 'Modèle de pilote', hybrid: 'GPU graphique hybride', drvDate: 'Date/taille du pilote', vid: 'ID du fournisseur', did: "ID de l'appareil" },
    unknown: 'Inconnu',
  },
  es: {
    titles: ['Información del sistema', 'Dispositivos de pantalla', 'Dispositivos de sonido', 'Notas de DxDiag'],
    sys: { report: 'Hora de este informe', machine: 'Nombre de equipo', machineId: 'Id. de equipo', os: 'Sistema operativo', lang: 'Idioma', maker: 'Fabricante del sistema', model: 'Modelo del sistema', bios: 'BIOS', cpu: 'Procesador', mem: 'Memoria', avail: 'Memoria disponible del SO', dx: 'Versión de DirectX', winDir: 'Directorio de Windows', user: 'Nombre de usuario' },
    dsp: { card: 'Nombre de tarjeta', maker: 'Fabricante', chip: 'Tipo de chip', key: 'Clave de dispositivo', dmem: 'Memoria de pantalla (VRAM)', ded: 'Memoria dedicada', shared: 'Memoria compartida', mode: 'Modo actual', out: 'Tipo de salida', drvName: 'Nombre del controlador', drvVer: 'Versión del controlador', drvModel: 'Modelo de controlador', hybrid: 'GPU de gráficos híbridos', drvDate: 'Fecha del controlador/tamaño', vid: 'Id. de proveedor', did: 'Id. de dispositivo' },
    unknown: 'Desconocido',
  },
};

function bar(title) { const d = '-'.repeat(Math.max(18, title.length)); return [d, title, d]; }
function row(label, value, indent = 8) { return ' '.repeat(indent) + label + ': ' + value; }

/** One display adapter block. */
function adapter(lang, g) {
  const t = L[lang].dsp, u = L[lang].unknown;
  const out = [
    row(t.card, g.name, 10), row(t.maker, g.maker, 7), row(t.chip, g.chip || g.name, 10),
    row('DAC type', 'Internal', 11), row('Device Type', 'Full Device (POST)', 8),
    row(t.key, 'Enum' + '\\' + 'PCI' + '\\' + 'VEN_' + g.vid.slice(2) + '&DEV_' + g.did.slice(2) + '&SUBSYS_00000000&REV_A1', 9),
    row(t.dmem, (g.ded + g.shared) + ' MB', 5), row(t.ded, g.ded + ' MB', 3), row(t.shared, g.shared + ' MB', 6),
    row(t.mode, g.mode || u, 7), row('Native Mode', g.mode ? '3840 x 2160(p) (60.000Hz)' : u, 7),
    row(t.out, 'HDMI', 8),
    row(t.drvName, 'fakedrv64.dll,fakedrv32.dll', 9),
    row(t.drvVer, g.drvVer || u, 8), row(t.drvModel, 'WDDM 3.1', 8),
  ];
  if (g.hybrid) out.push(row(t.hybrid, g.hybrid, 8));
  out.push(row(t.drvDate, '11/3/2024 12:00:00 AM, 1234567 bytes', 6), row(t.vid, g.vid, 11), row(t.did, g.did, 10), row('SubSys ID', '0x00000000', 10), row('Revision ID', '0x00A1', 8));
  if (g.trailingUnknownDriver) out.push(row(t.drvVer, u, 8));
  return out;
}

/**
 * Whole dxdiag text. Options: lang, cpu (full Processor value), ram (MB), firmware ('UEFI'|'BIOS'), gpus[], os, maker, model.
 * It always contains private-looking lines (machine name, user, GUID, IP, paths, BIOS version, serial).
 */
export function dxdiag(o = {}) {
  const lang = o.lang || 'en', s = L[lang].sys;
  const lines = [];
  lines.push(...bar(L[lang].titles[0]));
  lines.push(
    row(s.report, '1/2/2027, 10:00:00', 0), row(s.machine, FAKE.machine, 7), row(s.machineId, FAKE.guid, 9),
    row(s.os, o.os || 'Windows 11 Pro 64-bit (10.0, Build 26100) (26100.ge_release.240331-1435)', 9), row(s.lang, 'English (Regional Setting: English)', 17),
    row(s.maker, o.maker || 'Examplia Computers', 6), row(s.model, o.model || 'Boxy 100', 13),
    row(s.bios, FAKE.biosVersion + ' (type: ' + (o.firmware || 'UEFI') + ')', 21), row('BIOS Serial Number', FAKE.serial, 8),
    row(s.cpu, o.cpu || '12th Gen Intel(R) Core(TM) i5-12400 (12 CPUs), ~2.5GHz', 16),
    row(s.mem, (o.ram || 16384) + 'MB RAM', 18), row(s.avail, ((o.ram || 16384) - 400) + 'MB RAM', 6), row('Page File', '4000MB used, 9000MB available', 14),
    row(s.winDir, FAKE.winDir, 12), row(s.dx, 'DirectX 12', 12), row(s.user, o.userName || FAKE.user, 12),
    row('Network address', FAKE.ip, 7), row('Mail', FAKE.mail, 7), row('Profile folder', FAKE.userPath, 7),
  );
  lines.push('', ...bar(L[lang].titles[1]));
  (o.gpus || []).forEach((g, i) => { if (i) lines.push(''); lines.push(...adapter(lang, g)); });
  lines.push('', ...bar(L[lang].titles[2]), row('Description', 'Speakers (Fake Audio Device)', 9), row('Default Sound Playback', 'Yes', 3));
  lines.push('', ...bar(L[lang].titles[3]), row('Display Tab 1', 'No problems found.', 3));
  return lines.join('\r\n') + '\r\n';
}

/* ---- the synthetic machines ---- */
export const ARC = { name: 'Intel(R) Arc(TM) Graphics', maker: 'Intel Corporation', ded: 128, shared: 16000, mode: '3840 x 2160 (32 bit) (30Hz)', vid: '0x8086', did: '0x7D51', drvVer: '32.0.101.6130' };
export const RTX = { name: 'NVIDIA GeForce RTX 3060', maker: 'NVIDIA', ded: 12113, shared: 12187, mode: '3840 x 2160 (32 bit) (60Hz)', vid: '0x10DE', did: '0x2504', drvVer: '31.0.15.5222', hybrid: 'Discrete', trailingUnknownDriver: true };
export const UHD = { name: 'Intel(R) UHD Graphics 730', maker: 'Intel Corporation', ded: 128, shared: 8000, mode: null, vid: '0x8086', did: '0x4688', drvVer: '31.0.101.2127', hybrid: 'Integrated' };

export const geekomLike = (o = {}) => dxdiag({ cpu: 'Intel(R) Core(TM) Ultra 5 225H (14 CPUs), ~1.7GHz', ram: 32768, firmware: 'UEFI', gpus: [ARC], ...o });
export const dualGpu = (o = {}) => dxdiag({ cpu: '12th Gen Intel(R) Core(TM) i5-12400 (12 CPUs), ~2.5GHz', ram: 65536, firmware: 'UEFI', gpus: [RTX, UHD], ...o });

/** Made-up language: made-up labels, only the value patterns are real. */
export function unknownLanguage() {
  const bar2 = (t) => ['-----------------', t, '-----------------'];
  const lines = [
    ...bar2('ngoQ jIj'), 'QIj Hol: TESTPC-0001', 'HIjwI: Qapla (8 CPUs), ~3.2GHz', 'rIQ: 16384MB RAM', 'ghoS: 16000MB RAM', 'wa: ' + FAKE.winDir, '',
    ...bar2('mIw Dap'), 'ghItlh tIq: Fake Video Card A', 'tlhoy: Examplia', 'mIw: 3840 x 2160 (32 bit) (60Hz)', 'toy: 0x10DE', 'Hol: 0x2504',
    'ghItlh tIq: Fake Video Card B', 'tlhoy: Examplia', 'mIw: Unknown', 'toy: 0x8086', 'Hol: 0x4688', '',
    ...bar2('QonoS'), 'nuq: Fake speakers',
  ];
  return lines.join('\n') + '\n';
}

/* ---- encoders ---- */
function units(s) {
  const out = [];
  for (const ch of s) {
    const c = ch.codePointAt(0);
    if (c > 0xFFFF) out.push(0xD800 + ((c - 0x10000) >> 10), 0xDC00 + ((c - 0x10000) & 0x3FF));
    else out.push(c);
  }
  return out;
}
export const utf8 = (s, bom = false) => Uint8Array.from([...(bom ? [0xEF, 0xBB, 0xBF] : []), ...Buffer.from(s, 'utf8')]);
export function utf16le(s, bom = true) {
  const out = bom ? [0xFF, 0xFE] : [];
  for (const u of units(s)) out.push(u & 0xFF, u >> 8);
  return Uint8Array.from(out);
}
export function utf16be(s, bom = true) {
  const out = bom ? [0xFE, 0xFF] : [];
  for (const u of units(s)) out.push(u >> 8, u & 0xFF);
  return Uint8Array.from(out);
}
const HIGH = { '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, 'Š': 0x8A, '‹': 0x8B, 'Œ': 0x8C, 'Ž': 0x8E, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, 'š': 0x9A, '›': 0x9B, 'œ': 0x9C, 'ž': 0x9E, 'Ÿ': 0x9F };
export function cp1252(s) {
  return Uint8Array.from([...s].map((ch) => {
    const c = ch.codePointAt(0);
    if (c < 0x80 || (c >= 0xA0 && c <= 0xFF)) return c;
    return HIGH[ch] ?? 0x3F;
  }));
}
