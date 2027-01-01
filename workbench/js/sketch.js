// Turns a circuit into whiteboard items: a circuit diagram and written notes. Pure data, no screen code.
import { NAME } from './doctor.js';

const INK = '#111827';
const PINS = { battery: ['plus', 'minus'], sla: ['plus', 'minus'], solar: ['plus', 'minus'], led: ['anode', 'cathode'], cap: ['anode', 'cathode'], diode: ['anode', 'cathode'], zener: ['anode', 'cathode'],
  switch: ['a', 'b'], button: ['a', 'b'], fuse: ['a', 'b'], resistor: ['a', 'b'], ldr: ['a', 'b'], dcbulb: ['a', 'b'], acbulb: ['a', 'b'], motor: ['a', 'b'], buzzer: ['a', 'b'] };
const PINNAME = { plus: '+', minus: '−', anode: 'A', cathode: 'K', coll: 'C', com: 'COM', l1: 'L1', l2: 'L2' };
const nameOf = p => NAME[p.type] || p.type;
const value = p => p.ohm ? (p.ohm >= 1000 ? p.ohm / 1000 + 'kΩ' : p.ohm + 'Ω') : p.type === 'battery' ? (p.volt || 9) + 'V' : p.type === 'sla' ? '12V' : p.type === 'cap' && p.uf ? p.uf + 'µF' : '';

export const text = (x, y, v, f = 14, c = INK) => {
  const lines = v.split('\n');
  return { t: 'Text', c, x: Math.round(x), y: Math.round(y), w: Math.round(Math.max(...lines.map(l => l.length)) * f * .62 + 18), h: Math.round(lines.length * f * 1.4 + 14), f, v };
};
const line = (...p) => ({ t: 'Pen', c: INK, p: p.map(Math.round) });
const ring = (x, y, r) => line(...Array.from({ length: 21 }, (_, i) => [x + r * Math.cos(i * Math.PI / 10), y + r * Math.sin(i * Math.PI / 10)]).flat());

// A two-terminal symbol running down from (x, y) to (x, y+70). up = its first terminal is at the bottom.
function symbol(p, x, y, up) {
  const out = [], Y = v => up ? y + 70 - v : y + v;
  const L = (...pts) => out.push(line(...pts.map((v, i) => i % 2 ? Y(v) : x + v)));
  const lead = (a, b) => { L(0, 0, 0, a); L(0, b, 0, 70); };
  const t = p.type;
  if (t === 'battery' || t === 'sla' || t === 'solar') { lead(28, 42); L(-18, 28, 18, 28); L(-9, 42, 9, 42); out.push(text(x - 34, y + 8, '+', 14)); }
  else if (t === 'resistor' || t === 'ldr') { lead(15, 55); L(0, 15, 9, 19, -9, 27, 9, 35, -9, 43, 9, 51, 0, 55); }
  else if (t === 'switch' || t === 'button') { lead(20, 50); out.push(ring(x, y + 20, 3), ring(x, y + 50, 3)); if (t === 'switch') L(0, 47, 17, 24); else { L(10, 17, 10, 53); L(10, 35, 22, 35); } }
  else if (t === 'fuse') { lead(18, 52); L(-9, 18, 9, 18, 9, 52, -9, 52, -9, 18); L(0, 18, 0, 52); }
  else if (t === 'cap') { lead(30, 40); L(-15, 30, 15, 30); L(-15, 40, 15, 40); }
  else if (t === 'led' || t === 'diode' || t === 'zener') { lead(22, 48); L(-13, 22, 13, 22, 0, 46, -13, 22); L(-13, 48, 13, 48); if (t === 'led') { L(14, 28, 24, 20); L(16, 38, 26, 30); } }
  else {
    lead(18, 52); out.push(ring(x, y + 35, 17));
    if (t === 'dcbulb' || t === 'acbulb') out.push(line(x - 12, y + 23, x + 12, y + 47), line(x + 12, y + 23, x - 12, y + 47));
    else out.push(text(x - 14, y + 23, t === 'motor' ? 'M' : 'BZ', t === 'motor' ? 16 : 12));
  }
  const label = [nameOf(p), value(p)].filter(Boolean).join(' ');
  out.push(text(x + 20, y + 40, label, 11, '#2563eb'));
  return out;
}

// terminals joined by wires form one net
export function netsOf({ wires }) {
  const up = new Map();
  const find = k => { while (up.has(k)) k = up.get(k); return k; };
  wires.forEach(([a, b]) => { const x = find(a.join('.')), y = find(b.join('.')); if (x !== y) up.set(x, y); });
  return (i, role) => find(i + '.' + role);
}

// Reduce the circuit to series and parallel groups between the two ends of the supply. Returns null if it is not that simple.
export function tree(circuit) {
  const { parts } = circuit, net = netsOf(circuit);
  const sources = parts.map((p, i) => i).filter(i => ['battery', 'sla', 'solar'].includes(parts[i].type));
  if (sources.length !== 1 || parts.some(p => !PINS[p.type] && p.type !== 'node')) return null;
  const s = sources[0], plus = net(s, 'plus'), minus = net(s, 'minus');
  let edges = parts.map((p, i) => i).filter(i => i !== s && parts[i].type !== 'node')
    .map(i => ({ a: net(i, PINS[parts[i].type][0]), b: net(i, PINS[parts[i].type][1]), n: { i } }));
  const flip = n => n.i !== undefined ? { ...n, up: !n.up } : { kind: n.kind, list: (n.kind === 'series' ? [...n.list].reverse() : n.list).map(flip) };
  const turn = e => ({ a: e.b, b: e.a, n: flip(e.n) });
  const group = (kind, x, y) => ({ kind, list: [x, y].flatMap(n => n.kind === kind ? n.list : [n]) });
  const merge = () => {
    for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
      let e = edges[i], f = edges[j];
      if ((e.a === f.a && e.b === f.b) || (e.a === f.b && e.b === f.a)) {
        if (e.a !== f.a) f = turn(f);
        edges.splice(j, 1); edges[i] = { a: e.a, b: e.b, n: group('parallel', e.n, f.n) }; return true;
      }
      for (const m of [e.a, e.b]) {
        if (m === plus || m === minus || (f.a !== m && f.b !== m) || edges.filter(g => g.a === m || g.b === m).length !== 2) continue;
        if (e.b !== m) e = turn(e);
        if (f.a !== m) f = turn(f);
        edges.splice(j, 1); edges[i] = { a: e.a, b: f.b, n: group('series', e.n, f.n) }; return true;
      }
    }
    return false;
  };
  while (merge());
  if (edges.length !== 1) return null;
  let [e] = edges;
  if (e.a !== plus) e = turn(e);
  return e.a === plus && e.b === minus ? { source: s, root: e.n } : null;
}

function seriesDiagram(parts, { source, root }) {
  const out = [];
  const size = n => {
    if (n.i !== undefined) return { w: 140, h: 90 };
    const all = n.list.map(size), sum = k => all.reduce((t, s) => t + s[k], 0), max = k => Math.max(...all.map(s => s[k]));
    return n.kind === 'series' ? { w: max('w'), h: sum('h') } : { w: sum('w'), h: max('h') };
  };
  // draws a group with its wire at x, filling the height h
  const draw = (n, x, y, h) => {
    if (n.i !== undefined) { out.push(...symbol(parts[n.i], x, y, n.up)); if (h > 70) out.push(line(x, y + 70, x, y + h)); return; }
    if (n.kind === 'series') {
      let at = y;
      n.list.forEach((c, k) => { const ch = k === n.list.length - 1 ? y + h - at : size(c).h; draw(c, x, at, ch); at += ch; });
      return;
    }
    let cx = x;
    n.list.forEach(c => { draw(c, cx, y, h); cx += size(c).w; });
    const last = cx - size(n.list.at(-1)).w;
    out.push(line(x, y, last, y), line(x, y + h, last, y + h));
  };
  const h = Math.max(size(root).h, 90), x = 170, mid = 20 + (h - 70) / 2;
  draw(root, x, 20, h);
  out.push(...symbol(parts[source], 50, mid, false), line(50, mid, 50, 20, x, 20), line(50, mid + 70, 50, 20 + h, x, 20 + h));
  return out;
}

// Anything else: schematic symbols, + rail on top, - rail at the bottom, other junctions between
function busDiagram(circuit) {
  const { parts, wires } = circuit, net = netsOf(circuit), out = [], pins = parts.map(() => new Set());
  wires.forEach(w => w.forEach(([i, r]) => pins[i].add(r)));
  const s = parts.findIndex(p => ['battery', 'sla', 'solar'].includes(p.type));
  const plus = s < 0 ? null : net(s, 'plus'), minus = s < 0 ? null : net(s, 'minus');
  const buses = new Map();
  const tap = (key, x, y) => { if (!buses.has(key)) buses.set(key, []); buses.get(key).push([x, y]); };
  let x = 70;
  parts.forEach((p, i) => {
    if (p.type === 'node') return;
    const two = PINS[p.type];
    if (two) {
      out.push(...symbol(p, x, 60, false));
      two.forEach((r, k) => {
        if (!pins[i].has(r)) return;
        const key = net(i, r), y = k ? 130 : 60;
        // go straight to the rail when the way is clear, otherwise down the left side of the symbol
        if ((!k && key === plus) || (k && key !== plus)) tap(key, x, y);
        else { out.push(line(x, y, x - 40, y)); tap(key, x - 40, y); }
      });
      x += 150;
    } else {
      const roles = [...pins[i]], wide = Math.max(90, roles.length * 30 + 20);
      out.push(line(x - 20, 70, x + wide - 20, 70, x + wide - 20, 120, x - 20, 120, x - 20, 70), text(x - 18, 76, nameOf(p), 11, '#2563eb'));
      roles.forEach((r, k) => {
        const px = x + k * 30;
        out.push(text(px - 12, 100, PINNAME[r] || r.toUpperCase(), 9));
        const key = net(i, r);
        if (key === plus) { out.push(line(px, 70, px, 60)); tap(key, px, 60); } else { out.push(line(px, 120, px, 130)); tap(key, px, 130); }
      });
      x += wide + 70;
    }
  });
  const middle = [...buses.keys()].filter(k => k !== plus && k !== minus);
  const railY = k => k === plus ? 20 : k === minus ? 170 + middle.length * 24 : 165 + middle.indexOf(k) * 24;
  buses.forEach((taps, key) => {
    const y = railY(key), xs = taps.map(t => t[0]);
    out.push(line(Math.min(...xs), y, Math.max(...xs), y));
    taps.forEach(([px, py]) => out.push(line(px, py, px, y), ring(px, y, 2.5)));
  });
  return out;
}

export function diagram(circuit, title = 'Circuit diagram') {
  const t = tree(circuit);
  const items = t ? seriesDiagram(circuit.parts, t) : busDiagram(circuit);
  // make room for the title above
  items.forEach(it => { if (it.t === 'Text') it.y += 34; else it.p = it.p.map((v, i) => i % 2 ? v + 34 : v); });
  return [text(10, 0, title, 18), ...items];
}

const TRUTH = ['A B → out\n0 0 → 0\n0 1 → 0\n1 0 → 0\n1 1 → 1', 'A B → out\n0 0 → 0\n0 1 → 1\n1 0 → 1\n1 1 → 1', 'A → out\n0 → 1\n1 → 0',
  'A B → out\n0 0 → 1\n0 1 → 1\n1 0 → 1\n1 1 → 0', 'A B → out\n0 0 → 1\n0 1 → 0\n1 0 → 0\n1 1 → 0', 'A B → out\n0 0 → 0\n0 1 → 1\n1 0 → 1\n1 1 → 0'];
const GATE = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR'];

export function notes(circuit, title = 'Circuit notes') {
  const { parts } = circuit, has = t => parts.some(p => p.type === t), count = new Map();
  parts.forEach(p => { const n = [nameOf(p), value(p)].filter(Boolean).join(' '); count.set(n, (count.get(n) || 0) + 1); });
  const out = [title, '', 'Parts', ...[...count].map(([n, c]) => `• ${c} × ${n}`), '', 'How it works'];
  const how = [], t = tree(circuit);
  if (has('gate')) { const m = parts.find(p => p.type === 'gate').mode || 0; how.push(`${GATE[m]} gate truth table`, TRUTH[m]); }
  if (has('switch2')) how.push('Two 2-way switches control one light.', ...(has('inter') ? ['The intermediate switch adds a', 'third control point.'] : []));
  if (has('ne555')) how.push('The 555 charges and discharges the', 'capacitor to control its output.');
  if (has('npn')) how.push('A small base current lets the', 'transistor switch a larger current.');
  if (t) {
    const say = n => n.i !== undefined ? nameOf(parts[n.i]) : '(' + n.list.map(say).join(n.kind === 'series' ? ' → ' : ' | ') + ')';
    const path = say(t.root).replace(/^\((.*)\)$/, '$1');
    how.push('Current flows from + to −:', ...path.match(/.{1,38}(\s|$)|\S+/g).map(s => s.trim()));
    if (path.includes('→')) how.push('→ means in series.');
    if (path.includes('|')) how.push('| means in parallel.');
  }
  if (!how.length) how.push('Current flows from the supply through', 'the parts and back again.');
  const tips = [];
  if (has('led')) tips.push('• Keep a resistor in series with an LED.');
  if (has('acbulb') || has('socket') || has('inverter')) tips.push('• 230V can kill. On a real build, use', '  a qualified electrician.');
  tips.push('• Disconnect power before rewiring.');
  return [...out, ...how, '', 'Safety', ...tips].join('\n');
}
