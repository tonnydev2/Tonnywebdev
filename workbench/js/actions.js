// Carries out builds and repairs on the real board, with one step of undo.
import * as THREE from 'three';
import { checkCircuit } from './circuit.js';
import { scene } from './core.js';
import { extend, repair } from './builder.js';
import { NAME } from './doctor.js';
import { drawLeads } from './meter.js';
import { skinBattery } from './parts/basic.js';
import { label } from './parts/helpers.js';
import { leversUpdate } from './parts/extras.js';
import { restore, snapshot } from './projects.js';
import { allNodes, sim, state, termOf } from './state.js';
import { $ } from './ui.js';
import { flip, view } from './view.js';
import { placeComponent, solderWire } from './workbench.js';

let before = null;   // the board as it was before the last build or repair

export const boardHasParts = () => state.placed.length > 0;
export const canUndo = () => !!before;

function remember() {
  before = { data: snapshot(), fromSave: !!sim.fromSave, blown: state.placed.map(c => !!c.blown) };
}
const editMode = () => { if (view.active) $('viewBtn').click(); };

function place(part, x, z) {
  const { type, ...values } = part;
  const kept = state.pendingValues[type];
  state.pendingValues[type] = { ...kept, ...values };
  const count = state.placed.length;
  placeComponent(type, new THREE.Vector3(x, 0, z));
  if (kept) state.pendingValues[type] = kept; else delete state.pendingValues[type];
  if (state.placed.length === count) throw new Error('Could not place ' + type);
  return state.placed.at(-1);
}
const join = ([a, b]) => solderWire(termOf(state.placed[a[0]], a[1]), termOf(state.placed[b[0]], b[1]));

// ---------- auto wiring effect: parts appear one by one, then each wire is laid ----------
const showPart = (c, on) => { c.hidden = !on; c.group.visible = on; allNodes.forEach(n => { if (n.component === c) n.mesh.visible = on; }); };
const lay = (w, t) => {
  w.t = t; w.mesh.visible = t > 0;
  const g = w.mesh.geometry, total = g.index?.count || 0;
  g.setDrawRange(0, t < 1 ? Math.floor(total * t / 60) * 60 : Infinity);   // 60 indices = one ring of the tube
};
let run = 0;
function animate(parts, wires) {
  const mine = ++run;
  const PART = 220, WIRE = 450;
  const settle = () => { parts.forEach(c => showPart(c, true)); wires.forEach(w => lay(w, 1)); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return settle();
  parts.forEach(c => showPart(c, false)); wires.forEach(w => lay(w, 0));
  let start;
  const frame = now => {
    if (mine !== run) return settle();
    start ??= now + 400;   // let the board finish turning first
    const at = now - start, wired = at - parts.length * PART;
    parts.forEach((c, i) => { if (at >= i * PART) showPart(c, true); });
    wires.forEach((w, i) => lay(w, Math.min(1, Math.max(0, (wired - i * WIRE) / WIRE))));
    if (wired < wires.length * WIRE) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// clearing the circuit also wipes the whiteboard, so hold on to the drawing
const keepingDrawing = work => { const d = window.wbHelper?.get(); work(); if (d?.s.length) window.wbHelper.set(d); };

export function build(plan) {
  remember(); editMode();
  keepingDrawing(() => $('clearBtn').click()); sim.probes = []; drawLeads();
  // lay the parts out in a loop: top row left to right, bottom row right to left
  const n = plan.parts.length, cols = Math.ceil(n / 2), gap = Math.min(5, 25 / Math.max(1, cols - 1));
  plan.parts.forEach((part, i) => {
    const col = i < cols ? i : n - 1 - i;
    const c = place(part, (col - (cols - 1) / 2) * gap, i < cols ? -3.5 : 3.5);
    if (part.mode !== undefined) c.mode = part.mode;
  });
  plan.wires.forEach(join);
  if (plan.code) { $('code').value = plan.code; sim.sketch = null; }
  sim.fromSave = true;   // circuits the helper made earn no rank points
  checkCircuit();
  animate(state.placed, state.wires);
}

// Returns a description of what needs doing, without touching the board
export function read() {
  const parts = state.placed.map(c => ({ type: c.kind || c.type, volt: c.volt, ohm: c.ohm, uf: c.uf, blown: c.blown, sun: c.sun, mode: c.mode }));
  const wires = state.wires.map(w => [w.a, w.b].map(n => [state.placed.indexOf(n.component), n.role]));
  return { parts, wires };
}
export const inspect = () => { const c = read(); return { parts: c.parts, ...repair(c) }; };
export const planAdd = (items, target) => extend(read(), items, target);

function freeSpot() {
  for (const z of [-3.5, 3.5, 0, -7, 7]) for (let x = -12; x <= 12; x += 3.5)
    if (state.placed.every(c => Math.hypot(c.group.position.x - x, c.group.position.z - z) > 3)) return [x, z];
  return [0, 0];
}

const openSwitches = () => state.placed.filter(c => (c.type === 'switch' || c.type === 'socket') && !c.closed);
const anyOn = () => state.placed.some(c => c.lit || c.sounding || (c.type === 'motor' && Math.abs(c.w || 0) > 5));

// Applies the result of inspect() and returns a list of the changes made
export function applyFix(fix) {
  remember(); editMode();
  const done = [];
  const name = i => { const t = state.placed[i].kind || state.placed[i].type; return NAME[t] || t; };
  const end = ([i, role]) => `${name(i)} ${role}`;

  const bad = fix.remove.map(i => state.wires[i]);
  bad.forEach(w => done.push(`Removed the wire ${[w.a, w.b].map(n => end([state.placed.indexOf(n.component), n.role])).join(' – ')}`));
  bad.forEach(w => scene.remove(w.mesh));
  state.wires = state.wires.filter(w => !bad.includes(w));

  const had = [state.placed.length, state.wires.length];
  fix.newParts.forEach(part => { const c = place(part, ...freeSpot()); if (part.mode !== undefined) c.mode = part.mode; done.push(`Added a ${NAME[part.type] || part.type}${part.ohm ? ` (${part.ohm} Ω)` : ''}`); });
  fix.values.forEach(({ i, key, value }) => {
    const c = state.placed[i];
    if (key === 'blown') { c.blown = false; c.heat = 0; done.push('Replaced the blown fuse'); return; }
    c[key] = value;
    if (key === 'volt') { skinBattery(c); done.push(`Raised the battery to ${value} V`); }
    if (key === 'ohm') {
      c.group.children.filter(o => o.isSprite).forEach(o => c.group.remove(o));
      label(c.group, value < 1000 ? value + 'Ω' : value / 1000 + 'k', 0, 0.55, 0);
      done.push(`Changed the resistor to ${value} Ω`);
    }
    if (key === 'sun') done.push('Turned the sunlight back up');
  });
  fix.add.forEach(wire => { join(wire); done.push(`Wired ${wire.map(end).join(' – ')}`); });
  if (fix.code && !$('code').value.trim()) $('code').value = fix.code;

  // switch things on, so the repair can be seen working
  state.placed.filter(c => c.type === 'cu' && c.sw.includes(false)).forEach(c => { c.sw = [true, true, true]; leversUpdate(c); done.push('Switched the consumer unit levers on'); });
  checkCircuit();
  const open = openSwitches();
  // after adding parts only the new switches are closed; a repair closes them all
  if (fix.added) state.placed.slice(had[0]).filter(c => c.type === 'switch').forEach(c => flip([c]));
  else if (open.length) { flip(open); done.push('Closed the open switch(es)'); }
  const twoWay = state.placed.find(c => c.type === 'switch2');
  if (!fix.added && twoWay && !anyOn()) flip([twoWay]);
  if (done.length) sim.fromSave = true;
  else sim.fromSave = before.fromSave;
  drawLeads(); checkCircuit();
  animate(state.placed.slice(had[0]), state.wires.slice(had[1]));
  return done;
}

export function undo() {
  if (!before) return false;
  const { data, fromSave, blown } = before;
  before = null; editMode();
  keepingDrawing(() => restore(data));
  state.placed.forEach((c, i) => { if (c.type === 'fuse') c.blown = blown[i]; });
  sim.fromSave = fromSave;
  checkCircuit();
  return true;
}

export const showBoard = () => document.dispatchEvent(new Event('wb-show-board'));
