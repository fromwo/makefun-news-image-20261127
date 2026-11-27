// November 27 in One Frame — make.fun news-image-20261127
// A deterministic 1024x1024 news poster drawn from scratch with Node.js
// standard library only: no npm packages, no network, no clock, no random.
// Rendering uses a hand-built 5x7 bitmap font and a hand-written PNG
// encoder (zlib deflate + CRC32). Run: MAKEFUN_OUTPUT_DIR=out node main.ts

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// ---------------------------------------------------------------- palette
const NAVY = [18, 38, 62];       // header band, titles
const NAVY_SOFT = [32, 58, 88]; // header inner panel
const PAPER = [246, 241, 231];   // poster background
const CARD = [255, 255, 255];    // card background
const INK = [28, 43, 58];        // body text
const MUTED = [90, 107, 124];    // source lines
const GOLD = [201, 162, 39];     // date line, rules
const LINE = [216, 207, 188];    // hairlines
const BORDER = [168, 178, 190];  // card border
const RED = [179, 64, 46];
const TEAL = [46, 110, 106];
const BLUE = [42, 92, 140];
const AMBER = [176, 118, 28];
const GREEN = [58, 110, 74];
const PURPLE = [96, 74, 130];

// ---------------------------------------------------------------- canvas
const W = 1024;
const H = 1024;
const px = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) {
  px[i * 3] = PAPER[0]; px[i * 3 + 1] = PAPER[1]; px[i * 3 + 2] = PAPER[2];
}

function setPixel(x, y, c) {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function fillRect(x, y, w, h, c) {
  const x0 = Math.max(0, x), y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w), y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) setPixel(xx, yy, c);
  }
}
function hline(x, y, len, c, t) {
  fillRect(x, y, len, t, c);
}
function vline(x, y, len, c, t) {
  fillRect(x, y, t, len, c);
}
function line(x0, y0, x1, y1, c, t) {
  const dx = x1 - x0, dy = y1 - y0;
  const steps = Math.max(Math.abs(dx), Math.abs(dy), 1);
  for (let i = 0; i <= steps; i++) {
    const x = Math.round(x0 + (dx * i) / steps);
    const y = Math.round(y0 + (dy * i) / steps);
    fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
  }
}
function circleOutline(cx, cy, r, c, t) {
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    fillRect(
      Math.round(cx + r * Math.cos(rad)) - Math.floor(t / 2),
      Math.round(cy + r * Math.sin(rad)) - Math.floor(t / 2), t, t, c);
  }
}
function filledCircle(cx, cy, r, c) {
  for (let yy = -r; yy <= r; yy++) {
    const half = Math.floor(Math.sqrt(r * r - yy * yy));
    for (let xx = -half; xx <= half; xx++) setPixel(cx + xx, cy + yy, c);
  }
}
function ellipseOutline(cx, cy, rx, ry, rotDeg, c, t) {
  const rot = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rot), sin = Math.sin(rot);
  for (let a = 0; a < 360; a += 2) {
    const rad = (a * Math.PI) / 180;
    const ex = rx * Math.cos(rad), ey = ry * Math.sin(rad);
    const x = Math.round(cx + ex * cos - ey * sin);
    const y = Math.round(cy + ex * sin + ey * cos);
    fillRect(x - Math.floor(t / 2), y - Math.floor(t / 2), t, t, c);
  }
}
function filledTriangle(x0, y0, x1, y1, x2, y2, c) {
  const minY = Math.min(y0, y1, y2), maxY = Math.max(y0, y1, y2);
  for (let y = minY; y <= maxY; y++) {
    const xs = [];
    const edges = [[x0, y0, x1, y1], [x1, y1, x2, y2], [x2, y2, x0, y0]];
    for (const [ax, ay, bx, by] of edges) {
      if ((ay <= y && by > y) || (by <= y && ay > y)) {
        xs.push(Math.round(ax + ((y - ay) * (bx - ax)) / (by - ay)));
      }
    }
    if (xs.length >= 2) {
      const a = Math.min(...xs), b = Math.max(...xs);
      for (let x = a; x <= b; x++) setPixel(x, y, c);
    }
  }
}

// ------------------------------------------------------- 5x7 bitmap font
// Each glyph is 7 rows of 5 bits, most significant bit = leftmost pixel.
const G = {
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x1e],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x02, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  '0': [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  '1': [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  '2': [0x0e, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1f],
  '3': [0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e],
  '4': [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  '5': [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  '6': [0x0e, 0x10, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  '7': [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  '8': [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  '9': [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x01, 0x0e],
  ' ': [0, 0, 0, 0, 0, 0, 0],
  '.': [0, 0, 0, 0, 0, 0x0c, 0x0c],
  ',': [0, 0, 0, 0, 0x0c, 0x04, 0x08],
  "'": [0x04, 0x04, 0x08, 0, 0, 0, 0],
  ':': [0, 0x0c, 0x0c, 0, 0x0c, 0x0c, 0],
  ';': [0, 0x0c, 0x0c, 0, 0x0c, 0x04, 0x08],
  '-': [0, 0, 0, 0x0e, 0, 0, 0],
  '!': [0x04, 0x04, 0x04, 0x04, 0x04, 0, 0x04],
  '?': [0x0e, 0x11, 0x01, 0x06, 0x04, 0, 0x04],
  '(': [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ')': [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  '/': [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  '%': [0x19, 0x1a, 0x02, 0x04, 0x08, 0x0b, 0x13],
  '&': [0x0c, 0x12, 0x14, 0x08, 0x15, 0x12, 0x0d],
  '+': [0, 0x04, 0x04, 0x0e, 0x04, 0x04, 0],
  '=': [0, 0, 0x1f, 0, 0x1f, 0, 0],
  '"': [0x0a, 0x0a, 0x0a, 0, 0, 0, 0],
};

function textWidth(s, scale) {
  return s.length * 6 * scale - scale;
}
function drawChar(ch, x, y, scale, c) {
  ch = ch.toUpperCase();
  const rows = G[ch];
  if (!rows) throw new Error('missing glyph for ' + JSON.stringify(ch));
  for (let r = 0; r < 7; r++) {
    for (let col = 0; col < 5; col++) {
      if (rows[r] & (1 << (4 - col))) {
        fillRect(x + col * scale, y + r * scale, scale, scale, c);
      }
    }
  }
}
function drawText(s, x, y, scale, c) {
  for (let i = 0; i < s.length; i++) {
    drawChar(s[i], x + i * 6 * scale, y, scale, c);
  }
}
function drawTextCentered(s, cx, y, scale, c) {
  drawText(s, cx - Math.floor(textWidth(s, scale) / 2), y, scale, c);
}
function wrapText(s, maxWidth, scale) {
  const words = s.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? cur + ' ' + w : w;
    if (textWidth(test, scale) <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ---------------------------------------------------------------- icons
// Each icon is drawn inside a 64x64 box whose top-left is (x, y).
function iconGlobe(x, y, c) {
  const cx = x + 32, cy = y + 32;
  circleOutline(cx, cy, 26, c, 3);
  hline(cx - 26, cy - 1, 52, c, 3);
  ellipseOutline(cx, cy, 12, 26, 0, c, 3);
  ellipseOutline(cx, cy, 26, 12, 0, c, 3);
}
function iconAtom(x, y, c) {
  const cx = x + 32, cy = y + 32;
  ellipseOutline(cx, cy, 26, 10, 0, c, 3);
  ellipseOutline(cx, cy, 26, 10, 60, c, 3);
  ellipseOutline(cx, cy, 26, 10, 120, c, 3);
  filledCircle(cx, cy, 5, c);
}
function iconDrone(x, y, c) {
  const cx = x + 32, cy = y + 32;
  fillRect(cx - 9, cy - 6, 18, 12, c);
  line(cx - 8, cy - 4, cx - 22, cy - 18, c, 3);
  line(cx + 8, cy - 4, cx + 22, cy - 18, c, 3);
  line(cx - 8, cy + 4, cx - 22, cy + 18, c, 3);
  line(cx + 8, cy + 4, cx + 22, cy + 18, c, 3);
  circleOutline(cx - 24, cy - 20, 6, c, 3);
  circleOutline(cx + 24, cy - 20, 6, c, 3);
  circleOutline(cx - 24, cy + 20, 6, c, 3);
  circleOutline(cx + 24, cy + 20, 6, c, 3);
}
function iconStars(x, y, c) {
  const cx = x + 32, cy = y + 32;
  for (let i = 0; i < 12; i++) {
    const a = (i * 30 * Math.PI) / 180;
    filledCircle(Math.round(cx + 22 * Math.cos(a)), Math.round(cy + 22 * Math.sin(a)), 3, c);
  }
  filledCircle(cx, cy, 4, c);
}
function iconBank(x, y, c) {
  const cx = x + 32;
  filledTriangle(cx - 28, y + 26, cx + 28, y + 26, cx, y + 8, c);
  vline(cx - 22, y + 32, 18, c, 4);
  vline(cx - 2, y + 32, 18, c, 4);
  vline(cx + 18, y + 32, 18, c, 4);
  hline(cx - 28, y + 54, 56, c, 4);
}
function iconGavel(x, y, c) {
  line(x + 14, y + 18, x + 42, y + 46, c, 5);
  fillRect(x + 12, y + 34, 22, 10, c);
  line(x + 40, y + 12, x + 52, y + 24, c, 5);
  hline(x + 12, y + 54, 40, c, 4);
}

// ---------------------------------------------------------------- content
const CARDS = [
  {
    tag: 'DIPLOMACY', color: BLUE, icon: iconGlobe,
    title: 'TRUMP TO PUTIN: PULL BACK',
    body: 'Trump said he asked Putin last week to pull back Russian military aggression across Europe, hoping for a quick deal to end the war in Ukraine.',
    source: 'SOURCE: THE STANDARD / NDTV',
  },
  {
    tag: 'NUCLEAR', color: RED, icon: iconAtom,
    title: 'KIM VOWS BIGGER ARSENAL',
    body: 'Kim Jong Un called for wider use of tactical nuclear weapons and said output of nuclear material is being expanded after touring weapons plants.',
    source: 'SOURCE: KCNA VIA AL JAZEERA',
  },
  {
    tag: 'GULF', color: AMBER, icon: iconDrone,
    title: 'DRONE STRIKE KILLS TWO',
    body: 'Two Italians were killed in a drone strike in Kuwait. Iran denied blame as attacks on Gulf states rise amid the Hormuz standoff.',
    source: 'SOURCE: NDTV / RTHK',
  },
  {
    tag: 'EUROPE', color: PURPLE, icon: iconStars,
    title: 'EU BUDGET TALKS STALL',
    body: 'EU leaders failed to agree on a near 1.6 trillion euro budget for 2028-2034 after 12 hours of talks, with funding for Ukraine still unsettled.',
    source: 'SOURCE: SOUTH CHINA MORNING POST',
  },
  {
    tag: 'ECONOMY', color: TEAL, icon: iconBank,
    title: 'NEW CHIEF FOR THE ECB',
    body: "EU leaders picked Spain's Pablo Hernandez de Cos, a former Bank of Spain governor, to succeed Christine Lagarde when she steps down in February.",
    source: 'SOURCE: REUTERS / AP',
  },
  {
    tag: 'JUSTICE', color: GREEN, icon: iconGavel,
    title: 'UK TRAIN ATTACKER GUILTY',
    body: 'Anthony Williams, 33, was convicted of 14 counts of attempted murder over a knife rampage on a London-bound train last year.',
    source: 'SOURCE: CPS / REUTERS',
  },
];

// ---------------------------------------------------------------- header
fillRect(0, 0, W, 150, NAVY);
fillRect(0, 150, W, 4, GOLD);
drawTextCentered('THE WORLD IN SIX STORIES', 512, 16, 2, GOLD);
drawTextCentered('NOVEMBER 27 IN ONE FRAME', 512, 42, 5, CARD);
drawTextCentered('FRIDAY, 27 NOVEMBER 2026', 512, 100, 3, GOLD);
hline(392, 130, 240, GOLD, 2);

// ---------------------------------------------------------------- cards
const MARGIN = 24, GAP = 16;
const CARD_W = 480, CARD_H = 256;
const GRID_TOP = 170;
for (let i = 0; i < CARDS.length; i++) {
  const card = CARDS[i];
  const col = i % 2, row = Math.floor(i / 2);
  const x0 = MARGIN + col * (CARD_W + GAP);
  const y0 = GRID_TOP + row * (CARD_H + GAP);

  fillRect(x0, y0, CARD_W, CARD_H, CARD);
  // border
  hline(x0, y0, CARD_W, BORDER, 2);
  hline(x0, y0 + CARD_H - 2, CARD_W, BORDER, 2);
  vline(x0, y0, CARD_H, BORDER, 2);
  vline(x0 + CARD_W - 2, y0, CARD_H, BORDER, 2);
  // accent bar (tall) with the tag text right-aligned inside it
  fillRect(x0 + 2, y0 + 2, CARD_W - 4, 22, card.color);
  drawText(card.tag, x0 + CARD_W - 18 - textWidth(card.tag, 2), y0 + 8, 2, CARD);
  // icon box, left of the title
  fillRect(x0 + 18, y0 + 34, 64, 64, PAPER);
  card.icon(x0 + 18, y0 + 34, card.color);

  // title, wrapped to at most 2 lines, right of the icon
  const titleLines = wrapText(card.title, 366, 3);
  if (titleLines.length > 2) throw new Error('title overflow: ' + card.title);
  titleLines.forEach((ln, li) => {
    drawText(ln, x0 + 96, y0 + 36 + li * 26, 3, NAVY);
  });
  // thin rule under the title block
  hline(x0 + 18, y0 + 104, CARD_W - 36, LINE, 2);
  // body, wrapped to at most 5 lines
  const bodyLines = wrapText(card.body, CARD_W - 36, 2);
  if (bodyLines.length > 5) throw new Error('body overflow: ' + card.title);
  bodyLines.forEach((ln, li) => {
    drawText(ln, x0 + 18, y0 + 118 + li * 19, 2, INK);
  });
  // source line
  hline(x0 + 18, y0 + 216, CARD_W - 36, LINE, 2);
  drawText(card.source, x0 + 18, y0 + 228, 2, MUTED);
}

// ---------------------------------------------------------------- footer
drawTextCentered('SIX STORIES - ONE DAY - 27 NOVEMBER 2026', 512, 978, 2, NAVY);
drawTextCentered('ALL STORIES VERIFIED FROM REPORTS DATED 26-27 NOVEMBER 2026', 512, 1002, 2, MUTED);

// ---------------------------------------------------------------- PNG encoder
const CRC_TABLE = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])), 8 + data.length);
  return out;
}
function encodePNG() {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 2;   // color type 2 = RGB
  ihdr[10] = 0;  // compression
  ihdr[11] = 0;  // filter
  ihdr[12] = 0;  // interlace
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = process.env.MAKEFUN_OUTPUT_DIR || './out';
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'entry.png');
fs.writeFileSync(outPath, encodePNG());
console.log('wrote ' + outPath);
