// Custom keypad, keypad controller chip and multi-digit display.
import { icBoard } from './models.js';
import * as THREE from 'three';
import { part } from './helpers.js';

const P = .85;                                     // key spacing
const size = c => [c.cols * P + .6, c.rows * P + 1.1];
export const keyName = (c, i) => c.names?.[i] || String(i + 1);
const keyXZ = (c, i) => [(i % c.cols - (c.cols - 1) / 2) * P, (Math.floor(i / c.cols) - (c.rows - 1) / 2) * P + .2];
const range = n => Array.from({ length: n }, (_, i) => i);

const box = (g,x,z,w,h,f) => { g.fillStyle = f; g.fillRect(x - w/2, z - h/2, w, h); };
const word = (g,s,x,z,px,col='#e2e8f0',max) => { g.save(); g.translate(x,z); g.scale(.01,.01); g.font = `700 ${px*100}px system-ui`; g.textAlign = 'center'; g.fillStyle = col; g.fillText(s,0,px*35,max && max*100); g.restore(); };

const BOUNDS = { keypad: c => { const [w,d] = size(c); return [-w/2,-d/2,w/2,d/2]; }, kbc: () => [-1.6,-1.9,1.6,1.9], mdisplay: c => [-(c.digits*.4 + .3),-1.1,c.digits*.4 + .3,1.1] };
const terminals = {
  keypad: c => { const [w,d] = size(c); return [...range(c.rows).map(r => ['r'+(r+1), -w/2, keyXZ(c, r*c.cols)[1], 'R'+(r+1)]), ...range(c.cols).map(k => ['c'+(k+1), keyXZ(c,k)[0], d/2, 'C'+(k+1)])]; },
  kbc: () => [...range(5).map(i => ['r'+(i+1), -1.4, -1+i*.6, 'R'+(i+1)]), ...range(5).map(i => ['c'+(i+1), 1.4, -1+i*.6, 'C'+(i+1)]), ['vcc',-.6,-1.7,'+'], ['gnd',.6,-1.7,'−'], ['dp',-.6,1.8,'D+'], ['dm',.6,1.8,'D−']],
  mdisplay: () => [['vcc',-1.05,1,'+'], ['gnd',-.35,1,'−'], ['dio',.35,1,'DIO'], ['clk',1.05,1,'CLK']],
};

export const draw = {
  keypad: (g,c) => {
    const [w,d] = size(c);
    box(g,0,0,w,d,'#1f2937'); word(g,'✎ Rename keys',0,-d/2+.3,.26,'#7dd3fc',w-.2);
    range(c.rows * c.cols).forEach(i => { const [x,z] = keyXZ(c,i); box(g,x,z,P-.12,P-.12,c.down === i ? '#38bdf8' : '#e2e8f0'); word(g,keyName(c,i),x,z,.3,'#0f172a',P-.2); });
  },
  kbc: g => { box(g,0,0,2.8,3.4,'#14532d'); box(g,0,0,1.5,1.4,'#111'); word(g,'KEY',0,-.25,.34); word(g,'CTRL',0,.25,.34); terminals.kbc().forEach(([,x,z,t]) => word(g,t,x*.72,z*.82,.22,'#cbd5e1')); },
  mdisplay: (g,c) => {
    const w = c.digits * .8 + .6, text = (c.value || '').padStart(c.digits, ' ');
    box(g,0,0,w,2.2,'#0f172a');
    range(c.digits).forEach(i => word(g, c.value ? text[i] : '·', (i - (c.digits-1)/2) * .8, -.15, c.value ? 1.1 : .5, c.value ? '#ff3b3b' : '#7f1d1d'));
    terminals.mdisplay().forEach(([,x,,t]) => word(g,t,x,.6,.24,'#e2e8f0',.65));      // each name right above its pin
  },
};

// 3D: the flat drawing is painted onto the top of the part
export function paintFace(c) {
  const sig = [c.down, c.value, c.names?.join('|')].join();
  if (sig === c.sig) return;
  c.sig = sig;
  const g = c.canvas.getContext('2d'), [x0,z0,x1,z1] = BOUNDS[c.type](c);
  g.setTransform(64,0,0,64,-x0*64,-z0*64); draw[c.type](g,c); c.tex.needsUpdate = true;
}
function make(type, fields) {
  const [x0,z0,x1,z1] = BOUNDS[type]({ ...fields, type }), w = x1 - x0, d = z1 - z0;
  const c = part(type, w, d, 0x1f2937, terminals[type](fields));
  Object.assign(c, fields, { canvas: document.createElement('canvas') });
  c.canvas.width = Math.round(w*64); c.canvas.height = Math.round(d*64);
  c.tex = new THREE.CanvasTexture(c.canvas); c.tex.colorSpace = THREE.SRGBColorSpace;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(w,d), new THREE.MeshBasicMaterial({ map: c.tex, toneMapped: false }));
  face.rotation.x = -Math.PI/2; face.position.y = .3; c.group.add(face); c.face = face;
  paintFace(c);
  return c;
}
export const parts = {
  keypad: v => make('keypad', { rows: v.rows || 3, cols: v.cols || 3, names: [], down: null }),
  kbc: () => { const c = Object.assign(make('kbc', {}), { scan: 0, held: 0, queue: [], on: false }); icBoard(c, 2.8, 3.4, 'KEY CTRL', 20, 1.4); return c; },
  mdisplay: v => make('mdisplay', { digits: v.digits || 4, value: '' }),
};
export const bounds = BOUNDS;

// Once per frame
export function updateKeys(of, dc) {
  of('keypad').forEach(c => { if (c.down !== null && performance.now() > c.until) c.down = null; paintFace(c); });
  of('mdisplay').forEach(c => { if (dc(c,'vcc','gnd') < 3) c.value = ''; paintFace(c); });
  of('kbc').forEach(c => {
    c.on = dc(c,'vcc','gnd') > 3;
    if (!c.on) { c.queue = []; c.held = 0; return; }
    const wired = c.wiredCols || [];
    const col = wired.findIndex(k => dc(c,'c'+k,'gnd') < 1);        // a LOW column means a key on the row being scanned
    const first = c.scan * wired.length + 1;
    if (col >= 0) { const key = first + col; if (key !== c.held) c.queue.push(c.held = key); }
    else if (c.held >= first && c.held < first + wired.length) c.held = 0;
    c.scan = (c.scan + 1) % 5;                                      // next row
  });
}

// A tap on a keypad, at board point (x, z). Returns true if it hit one.
export function tapKeypad(placed, x, z) {
  return placed.filter(c => c.type === 'keypad').some(c => {
    const dx = x - c.group.position.x, dz = z - c.group.position.z, r = (c.rot || 0) % 4, [w,d] = size(c);
    const [lx, lz] = [[dx, dz], [dz, -dx], [-dx, -dz], [-dz, dx]][r];   // undo the part's rotation
    if (Math.abs(lx) > w/2 || Math.abs(lz) > d/2) return false;
    if (lz < -d/2 + .55) { rename(c); return true; }
    const i = range(c.rows * c.cols).find(i => { const [kx,kz] = keyXZ(c,i); return Math.abs(lx-kx) < P/2 && Math.abs(lz-kz) < P/2; });
    if (i !== undefined) { c.down = i; c.until = performance.now() + 400; paintFace(c); }
    return true;
  });
}

function rename(c) {
  const el = document.createElement('div');
  el.className = 'value-picker';
  el.innerHTML = `<div class="vp-card"><div class="vp-head"><b>Name your keys</b></div><div class="vp-body" style="display:grid;gap:6px;grid-template-columns:repeat(${c.cols},1fr)">${range(c.rows*c.cols).map(() => '<input maxlength="6" style="min-width:0;width:100%;text-align:center;padding:8px 2px">').join('')}</div><div class="vp-foot"><button type="button" class="vp-btn secondary">Cancel</button><button type="button" class="vp-btn primary">Save names</button></div></div>`;
  const inputs = [...el.querySelectorAll('input')], [cancel, save] = el.querySelectorAll('button');
  inputs.forEach((n,i) => { n.value = keyName(c,i); });
  cancel.onclick = () => el.remove();
  save.onclick = () => { c.names = inputs.map(n => n.value.trim()); paintFace(c); el.remove(); };
  el.addEventListener('keydown', e => e.stopPropagation());
  (document.getElementById('stage') || document.body).appendChild(el);
}
