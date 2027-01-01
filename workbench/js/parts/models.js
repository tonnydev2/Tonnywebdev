// Realistic 3D bodies: capacitor, buzzer, motor, IC boards and batteries.
import * as THREE from 'three';
import { canvasTex } from './textures.js';

const std = (color, metalness = 0.1, roughness = 0.45, extra) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
const steel = () => std(0xc9ced6, 0.9, 0.3);
function put(g, geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}
const cyl = (r, h, sides = 32) => new THREE.CylinderGeometry(r, r, h, sides);
const cube = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const print = (w, h, draw) => {
  const map = canvasTex(w, h, (c) => { c.textAlign = 'center'; c.textBaseline = 'middle'; draw(c, w, h); });
  map.colorSpace = THREE.SRGBColorSpace;
  return std(0xffffff, 0.1, 0.6, { map });
};
const words = (c, t, x, y, size, color) => { c.fillStyle = color; c.font = `bold ${size}px sans-serif`; c.fillText(t, x, y); };

export function capacitor(g) {
  // a cylinder's texture starts facing +z, so a quarter of the way round faces +x, the − lead
  const sleeve = print(512, 256, (c, w, h) => {
    c.fillStyle = '#1e3a8a'; c.fillRect(0, 0, w, h); c.fillStyle = '#dbe2ee'; c.fillRect(w * .18, 0, w * .14, h);
    [50, 128, 206].forEach(y => words(c, '−', w * .25, y, 50, '#111'));
    words(c, '25V 105°C', w * .03 + 80, h / 2, 30, '#fff');
  });
  put(g, cyl(0.42, 0.14), std(0x111111), 0, 0.15);
  put(g, cyl(0.45, 1.0), [sleeve, steel(), steel()], 0, 0.72);
  put(g, cyl(0.38, 0.04), steel(), 0, 1.23);
  [0, Math.PI / 3, -Math.PI / 3].forEach(a => { put(g, cube(0.6, 0.01, 0.025), std(0x555b66), 0, 1.255).rotation.y = a; });
}

export function buzzer(g) {
  const black = std(0x15161a, 0.1, 0.55);
  put(g, cyl(0.5, 0.55, 40), black, 0, 0.36);
  put(g, new THREE.TorusGeometry(0.46, 0.04, 10, 40), black, 0, 0.635).rotation.x = Math.PI / 2;
  put(g, cyl(0.12, 0.02), std(0x000000, 0, 1), 0, 0.645);
  put(g, cube(0.18, 0.01, 0.045), std(0xffffff), -0.28, 0.642);
  put(g, cube(0.045, 0.01, 0.18), std(0xffffff), -0.28, 0.642);
}

// horizontal DC motor with its shaft to the front; returns the group the fan hangs on
export function motor(g) {
  const can = new THREE.Group(); can.position.y = 0.62; can.rotation.x = Math.PI / 2; g.add(can);   // its y axis is the shaft
  put(can, cyl(0.5, 0.9), steel(), 0, -0.1);
  [-0.45, 0.45].forEach(x => put(can, cube(0.12, 0.88, 0.5), steel(), x, -0.1));
  put(can, cyl(0.46, 0.18), std(0x1f2937), 0, -0.64);
  put(can, cyl(0.17, 0.1), steel(), 0, 0.4);
  put(can, cyl(0.06, 0.4, 12), steel(), 0, 0.62);
  put(g, cube(0.8, 0.16, 0.6), std(0x374151), 0, 0.14, -0.05);
  return can;
}

// turn a part's plain base into a circuit board carrying a DIP chip
export function icBoard(c, w, d, name, pins = 14, wide = 0.62) {
  const g = c.group;
  g.children[0].material = print(512, Math.round(512 * d / w), (x, W, H) => {
    x.fillStyle = '#0d57b8'; x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(120,190,255,.45)'; x.lineWidth = 5;
    for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(0, H * i / 8); x.lineTo(W * .18, H * i / 8); x.lineTo(W * .36, H / 2); x.lineTo(W * .64, H / 2); x.lineTo(W * .82, H * i / 8); x.lineTo(W, H * i / 8); x.stroke(); }
    [[28, 28], [W - 28, 28], [28, H - 28], [W - 28, H - 28]].forEach(([px, py]) => {
      x.fillStyle = '#e5c76b'; x.beginPath(); x.arc(px, py, 20, 0, 7); x.fill(); x.fillStyle = '#111'; x.beginPath(); x.arc(px, py, 10, 0, 7); x.fill();
    });
  });
  const n = pins / 2, len = Math.max(0.9, n * 0.16);
  put(g, cube(len, 0.24, wide), std(0x141518, 0.1, 0.6), 0, 0.26);
  for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
    const x = (i - (n - 1) / 2) * len / n;
    put(g, cube(0.07, 0.04, 0.16), steel(), x, 0.24, s * (wide / 2 + 0.07));
    put(g, cube(0.07, 0.17, 0.04), steel(), x, 0.165, s * (wide / 2 + 0.14));
  }
  const top = print(256, 128, () => {});
  const face = put(g, new THREE.PlaneGeometry(len - 0.04, wide - 0.04), top, 0, 0.382); face.rotation.x = -Math.PI / 2;
  let shown;
  c.print = text => {
    if (text === shown) return; shown = text;
    const x = top.map.image.getContext('2d');
    x.fillStyle = '#141518'; x.fillRect(0, 0, 256, 128);
    x.fillStyle = '#555'; x.beginPath(); x.arc(0, 64, 18, 0, 7); x.fill();   // pin 1 notch
    words(x, text, 132, 66, text.length > 5 ? 40 : 56, '#d1d5db'); top.map.needsUpdate = true;
  };
  c.print(name);
}

export function slaBlock(g, base) {
  const W = 2.6, H = 1.6, D = 1.2;
  put(g, cube(W, H, D), std(0x22262e, 0.1, 0.6), 0, base + H / 2);
  put(g, cube(W + 0.06, 0.18, D + 0.06), std(0x111318), 0, base + H + 0.09);
  const face = print(512, 256, (c, w, h) => {
    c.fillStyle = '#f8fafc'; c.fillRect(0, 0, w, h); c.fillStyle = '#dc2626'; c.fillRect(0, 0, w, 56);
    words(c, 'SEALED LEAD ACID', w / 2, 30, 34, '#fff'); words(c, '12V 7Ah', w / 2, 136, 78, '#111'); words(c, 'Rechargeable', w / 2, 214, 30, '#111');
  });
  put(g, new THREE.PlaneGeometry(W * .86, H * .74), face, 0, base + H * .5, D / 2 + 0.005);
  [[-0.9, 0xdc2626], [0.9, 0x111111]].forEach(([x, col]) => {
    put(g, cube(0.42, 0.14, 0.42), std(col), x, base + H + 0.25); put(g, cube(0.2, 0.32, 0.06), steel(), x, base + H + 0.46);
  });
  return base + H + 0.55;   // height of the terminals
}

// one round cell lying on its side, + cap at +x
export function cell(g, volt) {
  const wrap = print(512, 256, (c, w, h) => {
    c.fillStyle = '#16130f'; c.fillRect(0, 0, w, h); c.fillStyle = '#c2701c'; c.fillRect(0, 0, w, h * .3);
    // the cylinder is turned on its side, so the lettering is drawn turned to match
    for (const x of [w * .25, w * .75]) { c.save(); c.translate(x, h * .62); c.rotate(-Math.PI / 2); words(c, `${volt}V`, 0, 0, 52, '#fff'); c.restore(); }
  });
  put(g, cyl(0.55, 1.9), [wrap, steel(), steel()]).rotation.z = -Math.PI / 2;
  put(g, cyl(0.18, 0.18), steel(), 1.04).rotation.z = Math.PI / 2;
  put(g, cyl(0.36, 0.05), steel(), -0.96).rotation.z = Math.PI / 2;
}
