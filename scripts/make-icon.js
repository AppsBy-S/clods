// Genera build/icon.ico y build/icon.png: icono original de Clods (dos "perfiles" que se cruzan
// sobre un cuadrado redondeado). Dibujado píxel a píxel, sin dependencias.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

const lerp = (a, b, t) => a + (b - a) * t;
function over(dst, src) { // composición "source over" con alfa no premultiplicado
  const a = src[3] + dst[3] * (1 - src[3]);
  if (a === 0) return [0, 0, 0, 0];
  return [0, 1, 2].map((i) => (src[i] * src[3] + dst[i] * dst[3] * (1 - src[3])) / a).concat([a]);
}

// Dos temas: antracita (oscuro) y crema (claro). Mismo dibujo, fondo y cruce adaptados.
const THEMES = {
  dark: { from: [52, 54, 60], to: [34, 36, 41], cross: [255, 250, 240, 0.88] },
  light: { from: [248, 244, 234], to: [234, 226, 210], cross: [46, 48, 54, 0.82], edge: [210, 200, 182] },
};

// Muestra el color en un punto (u,v) en [0,1]
function sample(u, v, th) {
  let c = [0, 0, 0, 0];
  // cuadrado redondeado
  const r = 0.22, m = 0.04;
  const qx = Math.max(Math.abs(u - 0.5) - (0.5 - m - r), 0);
  const qy = Math.max(Math.abs(v - 0.5) - (0.5 - m - r), 0);
  const d = Math.hypot(qx, qy);
  if (d <= r) {
    const t = (u + v) / 2; // degradado diagonal suave
    c = over(c, [lerp(th.from[0], th.to[0], t), lerp(th.from[1], th.to[1], t), lerp(th.from[2], th.to[2], t), 1]);
    // borde fino en el tema claro para que se vea sobre fondos blancos
    if (th.edge && d > r - 0.012) c = over(c, [...th.edge, 1]);
  }
  // dos círculos que se solapan: los dos perfiles
  const inA = Math.hypot(u - 0.39, v - 0.47) <= 0.205;
  const inB = Math.hypot(u - 0.61, v - 0.53) <= 0.205;
  if (inA) c = over(c, [242, 160, 82, 1]);    // ámbar
  if (inB) c = over(c, [72, 190, 162, 0.94]); // verde agua
  if (inA && inB) c = over(c, th.cross);       // la intersección: el "cambio"
  return c;
}

function render(size, th) {
  const ss = 4; // supermuestreo para suavizar bordes
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let acc = [0, 0, 0, 0];
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const p = sample((x + (sx + 0.5) / ss) / size, (y + (sy + 0.5) / ss) / size, th);
        acc = [acc[0] + p[0] * p[3], acc[1] + p[1] * p[3], acc[2] + p[2] * p[3], acc[3] + p[3]];
      }
      const a = acc[3] / (ss * ss);
      const o = (y * size + x) * 4;
      buf[o] = a ? Math.round(acc[0] / acc[3]) : 0;
      buf[o + 1] = a ? Math.round(acc[1] / acc[3]) : 0;
      buf[o + 2] = a ? Math.round(acc[2] / acc[3]) : 0;
      buf[o + 3] = Math.round(a * 255);
    }
  }
  return png(size, buf);
}

function ico(pngs, sizes) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(sizes.length, 4);
  let offset = 6 + 16 * sizes.length;
  const dir = sizes.map((s, i) => {
    const e = Buffer.alloc(16);
    e[0] = s >= 256 ? 0 : s; e[1] = s >= 256 ? 0 : s;
    e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(pngs[i].length, 8); e.writeUInt32LE(offset, 12);
    offset += pngs[i].length;
    return e;
  });
  return Buffer.concat([header, ...dir, ...pngs]);
}

const sizes = [16, 24, 32, 48, 64, 128, 256];
const outDir = path.join(__dirname, '..', 'build');
const rendererDir = path.join(__dirname, '..', 'src', 'renderer');
fs.mkdirSync(outDir, { recursive: true });
for (const [name, th] of Object.entries(THEMES)) {
  const pngs = sizes.map((s) => render(s, th));
  fs.writeFileSync(path.join(outDir, `icon-${name}.ico`), ico(pngs, sizes));
  fs.writeFileSync(path.join(rendererDir, `icon-${name}.png`), pngs[sizes.length - 1]);
}
// El icono del ejecutable y del instalador es el oscuro (tema por defecto).
fs.copyFileSync(path.join(outDir, 'icon-dark.ico'), path.join(outDir, 'icon.ico'));
fs.copyFileSync(path.join(rendererDir, 'icon-dark.png'), path.join(outDir, 'icon.png'));
console.log('Iconos generados: build/icon-dark.ico, build/icon-light.ico');
