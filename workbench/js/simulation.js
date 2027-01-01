// Circuit solver (nodal analysis), simulation step and wire colouring.
import { runBoards } from './arduino.js';
import { leversUpdate, links } from './parts/extras.js';
import { MOTOR, RATIOS, latch, settle, stamp } from './parts/advanced-core.js';
import { spinMotor, timer555, update } from './parts/advanced.js';
import { allNodes, sim, state, termOf } from './state.js';
import { setStatus } from './ui.js';

const H = 0.001;           // transient time step: 20 samples per 50 Hz cycle
const WINDOW = 100;        // 100 ms of samples for the average and AC (RMS) readings
const AL = 2e-4;           // henries per turn squared (iron core)
const BETA = 100;           // transistor current gain
const shorts = new Map();  // terminal -> short still burning there
const history = [];        // recent node voltages
const TRACE = 4000;        // 4 s of each light's voltage, enough to time slow switching
const STEADY_HZ = 20;      // slower than this is seen as flicker
const LAMPS = { led: ['anode','cathode'], dcbulb: ['a','b'], acbulb: ['a','b'], socket: ['l','n'] };
const lamps = () => state.placed.filter(c => LAMPS[c.type]);
const rms = v => Math.sqrt(v.reduce((t,x) => t + x * x, 0) / (v.length || 1));

// Cycles per second: count swings from below the average to above it
function frequency(v) {
  const mean = v.reduce((t,x) => t + x, 0) / v.length;
  const th = Math.max(0.5, v.reduce((t,x) => Math.max(t, Math.abs(x - mean)), 0) * 0.25);
  let low = false, first = -1, last = -1, n = 0;
  v.forEach((x,i) => {
    if (x - mean < -th) low = true;
    else if (low && x - mean > th) { low = false; if (first < 0) first = i; else n++; last = i; }
  });
  return n ? n / ((last - first) * H) : 0;
}

// Step the circuit through real time so that changing currents induce voltages
function transient(dt) {
  const of = t => state.placed.filter(c => c.type === t);
  if (history[0] && history[0].length !== allNodes.length) history.length = 0;
  const steps = Math.max(1, Math.min(20, Math.round(dt / H)));
  for (let s = 0; s < steps; s++) {
    sim.time = (sim.time || 0) + H;
    sim.pwmT = (sim.time * 100) % 1;
    const V = solve(true, null, null, H, 1, sim.time);
    const across = (c, a, b) => V[allNodes.indexOf(termOf(c,a))] - V[allNodes.indexOf(termOf(c,b))];
    of('cap').forEach(c => c.v = across(c,'anode','cathode'));
    latch(of, across, () => 0);                        // logic gates
    of('ne555').forEach(c => timer555(c, r => across(c,r,'gnd'), across(c,'vcc','gnd')));
    lamps().forEach(c => { (c.trace ||= []).push(across(c, ...LAMPS[c.type])); if (c.trace.length > TRACE) c.trace.shift(); });
    history.push(V);
    if (history.length > WINDOW) history.shift();
  }
  sim.pwmT = 0;
  lamps().forEach(c => {
    c.hz = frequency(c.trace);
    // fast: smooth over 100 ms. Slow or one-off pulses: only the last 20 ms, so each one is seen
    c.win = c.trace.slice(c.hz >= STEADY_HZ ? -WINDOW : -20);
  });
  const N = history.length;
  sim.volts = allNodes.map((_,i) => history.reduce((t,V) => t + V[i], 0) / N);
  // AC part of each node, so that the difference of two nodes is right for in-phase and opposite signals
  return history.map(V => ({ w: 1 / N, P: V, Q: V }));
}

// Lets a sketch see the effect of a pin it has only just changed
sim.resolve = () => {
  if (!state.placed.some(c => c.type === 'transformer' || c.type === 'inverter')) sim.volts = solve(true, null, null, 0.001, 1);
};

export function simulate(dt) {
  state.placed.filter(c => c.type === 'kbc').forEach(c => c.wiredCols = [1,2,3,4,5].filter(k => { const n = termOf(c,'c'+k); return state.wires.some(w => w.a === n || w.b === n); }));
  runBoards();
  // Solve each slice of the PWM cycle, then take the weighted average
  const duties = state.placed.filter(b => b.type === 'arduino').flatMap(b => Object.values(b.out || {})).filter(d => d > 0 && d < 1);
  const cuts = [...new Set([0, ...duties, 1])].sort((a,b) => a-b);
  const live = state.placed.some(c => c.type === 'transformer' || c.type === 'inverter');
  if (!live) { history.length = 0; lamps().forEach(c => { c.trace = c.win = null; c.hz = 0; c.litAt = null; }); }
  const slices = live ? transient(dt) : cuts.slice(0,-1).map((t,k) => {
    sim.pwmT = t;
    return { w: cuts[k+1] - t, P: solve(true, null, null, dt, 1), Q: solve(true, null, null, dt, -1) };
  });
  sim.pwmT = 0;
  const mix = f => allNodes.map((_,i) => slices.reduce((t,x) => t + x.w * f(x.P[i], x.Q[i]), 0));
  if (!live) {
    sim.volts = mix((p,q) => (p+q)/2);     // DC part
    sim.acVolts = mix((p,q) => (p-q)/2);   // AC part
  }
  const across = (V, c, a, b) => V[allNodes.indexOf(termOf(c,a))] - V[allNodes.indexOf(termOf(c,b))];
  // AC reading between two terminals
  const acAcross = (c, a, b) => {
    if (!live) return across(sim.acVolts,c,a,b);
    if (c.win && LAMPS[c.type][0] === a) return rms(c.win);
    const mean = across(sim.volts,c,a,b);
    return Math.sqrt(slices.reduce((t,x) => t + x.w * (across(x.P,c,a,b) - mean) ** 2, 0));
  };
  const of = t => state.placed.filter(c => c.type === t);
  // AC volts between two node numbers (used by the meter and wire current display)
  sim.ac = (i, j) => {
    if (!live) return Math.abs((sim.acVolts[i] ?? 0) - (sim.acVolts[j] ?? 0)) || 0;
    const mean = sim.volts[i] - sim.volts[j];
    return Math.sqrt(slices.reduce((t,x) => t + x.w * (x.P[i] - x.P[j] - mean) ** 2, 0)) || 0;
  };
  update(of, across, sim, dt, acAcross, live);
  of('npn').forEach(c => { c.ring.visible = !!c.on; });     // ring lights while the transistor conducts
  let short = false;
  // remember where each short is, so sparks can be drawn there; size grows with the volts shorted
  const burn = (c, roles, volts) => {
    short = true;
    const ends = roles.map(r => termOf(c,r));
    // wires carrying the fault current; the newest of them is taken as the one that made the fault
    const amps = state.wires.map(w => {
      const i = allNodes.indexOf(w.a), j = allNodes.indexOf(w.b);
      return (Math.abs(sim.volts[i] - sim.volts[j]) + (sim.ac(i, j) || 0)) / 0.01;
    });
    const top = Math.max(0, ...amps), w = state.wires.findLast((_, k) => top > 1 && amps[k] > top / 2);
    let pos = ends[0].pos;
    if (w) pos = !ends.includes(w.b) ? w.b.pos : !ends.includes(w.a) ? w.a.pos : w.a.pos.clone().lerp(w.b.pos, 0.5);
    shorts.set(w || ends[0], { pos, volts, until: performance.now() + 600 });   // lingers if a breaker clears it at once
  };
  of('battery').forEach(b => {
    const v0 = b.volt || 9, drop = v0 - across(sim.volts,b,'plus','minus');
    if (drop > (live ? 0.75 : 0.5) * v0) burn(b, ['plus','minus'], Math.min(drop, v0));
  });
  of('inverter').forEach(c => {
    if (c.running && (!live || history.length === WINDOW) && 230 - Math.abs(acAcross(c,'l','n')) > 115) burn(c, ['l','n'], 230 - Math.abs(acAcross(c,'l','n')));
    c.running = across(sim.volts,c,'plus','minus') > 7;
    if (c.led) c.led.material.emissiveIntensity = c.running ? 5 : 0;
  });
  sim.sparks = [];
  shorts.forEach((s, key) => {
    if (performance.now() > s.until || !(state.wires.includes(key) || allNodes.includes(key))) shorts.delete(key);
    else sim.sparks.push({ pos: s.pos, volts: s.volts, size: 0.35 * Math.log2(1 + s.volts) });
  });
  if (short) of('cu').forEach(c => { c.sw[1] = c.sw[2] = false; leversUpdate(c); });
  of('cc').forEach(c => {
    const vb = across(sim.volts,c,'cathode','bm');
    c.loadOn = vb > (c.loadOn === false ? 11.5 : 10.5);
    c.model.show(Math.abs(vb) < 0.3 ? '--.-' : vb.toFixed(1), !!c.on && across(sim.volts,c,'anode','cathode') > 0.3);
  });
  of('jbox').forEach(c => c.model.terminals.forEach(t => {
    const node = allNodes.find(n => n.component === c && n.role === t.td.id);
    t.ledMat.color.setHex(state.wires.some(w => w.a === node || w.b === node) ? t.td.accent : 0x222222);
  }));
  of('socket').forEach(c => {
    const level = Math.min(1, (acAcross(c,'l','n') / 230) ** 2);
    c.lit = c.closed && level > 0.15; c.glow.material.emissiveIntensity = c.lit ? level * 5 : 0;
  });
  let lit = of('socket').filter(c => c.lit).length, spinning = 0, over = false;
  const speeds = [];
  const show = (c, level) => { setLED(c, !short && level > 0.15, level * 0.02); if (c.lit) lit++; };
  of('led').forEach(l => {
    const amps = live ? l.win.reduce((t,v) => t + 2 * Math.max(0, v - 2) / 20, 0) / l.win.length : slices.reduce((t,x) => t + x.w * [x.P,x.Q].reduce((u,V) => u + Math.max(0, across(V,l,'anode','cathode') - 2) / 20, 0), 0);
    const high = amps > 0.03 && acAcross(l,'anode','cathode') > 20; over ||= high;
    setLED(l, !short && !high && amps > 0.0001, high ? 0 : Math.max(amps, 0.004)); if (l.lit) lit++;
  });
  of('dcbulb').forEach(c => {
    const v = live ? rms(c.win) : Math.sqrt(slices.reduce((t,x) => t + x.w * (across(x.P,c,'a','b')**2 + across(x.Q,c,'a','b')**2) / 2, 0));
    if (v > 20) over = true;
    show(c, v > 20 ? 0 : Math.min(1, (v/9)**2));
  });
  of('acbulb').forEach(c => {
    // a sudden change in DC (switching on or off) gives a short flash; steady DC does not
    const dc = across(sim.volts,c,'a','b');
    if (Math.abs(dc - (c.prev || 0)) > 4) c.flash = performance.now() + 300;
    c.prev = dc;
    show(c, Math.max(performance.now() < c.flash ? 0.8 : 0, Math.min(1, (acAcross(c,'a','b')/230)**2)));
  });
  of('motor').forEach(m => {
    const dcV = short ? 0 : across(sim.volts,m,'a','b'), acV = Math.abs(acAcross(m,'a','b'));
    const w = spinMotor(m, dcV, Math.min(dt, 0.05));
    m.fan.rotation.y += w / 50 * Math.min(dt, 0.05);   // drawn 50x slower than real
    if (!short && acV > 1) { m.fan.rotation.y += Math.sin(performance.now() / 15) * 0.02; over ||= acV > 20; }
    if (Math.abs(w) > 5) { spinning++; speeds.push(Math.round(Math.abs(w) * 9.549 / 100) * 100 + ' rpm'); }
  });
  of('buzzer').forEach(c => {
    c.sounding = !short && across(sim.volts,c,'a','b') > 3;
    if (c.sounding && performance.now() - (c.beeped || 0) > 400) {
      c.beeped = performance.now(); sim.audio ||= new AudioContext();
      const o = sim.audio.createOscillator(), g = sim.audio.createGain();
      o.frequency.value = 900; g.gain.value = 0.04; o.connect(g).connect(sim.audio.destination);
      o.start(); o.stop(sim.audio.currentTime + 0.25);
    }
  });
  if (!live) of('cap').forEach(c => c.v = across(sim.volts,c,'anode','cathode'));   // live: kept step by step
  // a flickering light still counts as working between its flashes
  let flicker = '';
  if (live) {
    const recent = lamps().filter(c => { if (c.lit) c.litAt = sim.time; return c.litAt != null && sim.time - c.litAt < 2.5; });
    lit = recent.length;
    const slow = recent.find(c => c.hz && c.hz < STEADY_HZ);
    if (slow) flicker = `, flickering at ${slow.hz.toFixed(1)} Hz`;
  }
  const key = [short, over, lit, spinning, speeds, flicker].join();
  if (key === sim.lastState) return;
  sim.lastState = key;
  if (short) setStatus('⚠️ Short circuit!', 'err');
  else if (over) setStatus('⚠️ 230V AC is too high for an LED, DC bulb or DC motor.', 'err');
  else if (lit || spinning) setStatus(`✅ Working: ${lit} light(s) on${flicker}, ${spinning} motor(s) turning${speeds.length ? ' at ' + speeds.join(', ') : ''}.`, 'ok');
  else setStatus('Nothing is powered. Check the loop, switches and part type.', 'warn');
}
export function colorWires() {
  const spread = (side, roles, extra = []) => {
    const seen = new Set([...extra, ...allNodes.filter(n => roles.includes(n.component.type + '.' + n.role))]);
    const join = (a, b) => { if (seen.has(a) && !seen.has(b) && !side.has(b)) return seen.add(b); };
    let grew = true;
    while (grew) {
      grew = false;
      state.wires.forEach(w => { if (join(w.a, w.b) || join(w.b, w.a)) grew = true; });
      state.placed.filter(c => /switch|inter|button|fuse/.test(c.type) && c.type !== 'inverter').forEach(c => {
        const t = allNodes.filter(n => n.component === c);
        t.forEach(a => t.forEach(b => { if (join(a, b)) grew = true; }));
      });
      state.placed.filter(c => c.type === 'cu' || c.type === 'jbox' || c.type === 'arduino').forEach(c => links(c).forEach(([a, b]) => {
        const A = allNodes.find(n => n.component === c && n.role === a), B = allNodes.find(n => n.component === c && n.role === b);
        if (join(A, B)) grew = true; if (join(B, A)) grew = true;
      }));
    }
    return seen;
  };
  // Diode bridge outputs: a net joining 2+ cathodes is DC positive, 2+ anodes is DC negative
  const bridge = { anode: [], cathode: [] };
  state.placed.filter(c => c.type === 'diode').forEach(d => allNodes.filter(n => n.component === d).forEach(n => {
    const net = [...spread(new Set(), [], [n])], count = r => net.filter(x => x.component.type === 'diode' && x.role === r).length;
    if (count('cathode') > 1 && !count('anode')) bridge.cathode.push(n);
    if (count('anode') > 1 && !count('cathode')) bridge.anode.push(n);
  }));
  const neg = spread(new Set(), ['battery.minus','arduino.gnd','inverter.n','solar.minus','cc.pvm','cc.bm','cc.lm','transformer.s2'], bridge.anode);
  const pos = spread(new Set(), ['battery.plus','arduino.v5','inverter.l','solar.plus','cc.lp','transformer.s1',
    ...[2,3,4,5,6,7,8,9,10,11,12,13].map(p => 'arduino.d' + p)], bridge.cathode);
  const earth = spread(new Set(), ['socket.e','cu.ein','cu.eb','jbox.earth']);
  // carry positive on through loads (diodes and LEDs only forwards) until it reaches the return side
  const PASS = { resistor: ['a','b'], fuse: ['a','b'], zener: ['anode','cathode'], dcbulb: ['a','b'], acbulb: ['a','b'],
    motor: ['a','b'], buzzer: ['a','b'], ldr: ['a','b'], pot: ['a','w','b'], npn: ['coll','cathode'], diode: ['anode','cathode'], led: ['anode','cathode'] };
  const steps = state.wires.flatMap(w => [[w.a, w.b], [w.b, w.a]]);
  state.placed.forEach(c => {
    const t = allNodes.filter(n => n.component === c), at = r => t.find(n => n.role === r);
    if (/switch|inter|button|fuse/.test(c.type) && c.type !== 'inverter') t.forEach(x => t.forEach(y => steps.push([x, y])));
    if (c.type === 'cu' || c.type === 'jbox' || c.type === 'arduino') links(c).forEach(([x, y]) => steps.push([at(x), at(y)], [at(y), at(x)]));
    const p = PASS[c.type];
    if (p) for (let k = 1; k < p.length; k++) {
      steps.push([at(p[k-1]), at(p[k])]);
      if (c.type !== 'diode' && c.type !== 'led') steps.push([at(p[k]), at(p[k-1])]);
    }
  });
  for (let grew = true; grew;) {
    grew = false;
    steps.forEach(([x, y]) => { if (pos.has(x) && y && !pos.has(y) && !neg.has(y)) { pos.add(y); grew = true; } });
  }
  state.wires.forEach(w => {
    w.mesh.material.color.setHex(earth.has(w.a) || earth.has(w.b) ? 0x16a34a : pos.has(w.a) || pos.has(w.b) ? 0xdc2626 : 0x111111);
    w.mesh.material.emissive?.setHex(0);
  });
}

// Nodal analysis: returns the voltage at every terminal
export function solve(powered, testA, testB, dt, phase = 1, time = null) {
  const tx = state.placed.filter(c => c.type === 'transformer');
  const tran = time !== null;
  const n = allNodes.length, size = n + tx.length * (tran ? 2 : 1), id = x => allNodes.indexOf(x);
  const term = (c, role) => id(allNodes.find(q => q.component === c && q.role === role));
  const of = t => state.placed.filter(c => c.type === t);
  const valves = powered ? [...of('led'), ...of('diode'), ...of('npn'), ...of('cc')] : [];
  valves.forEach(d => d.on ??= d.type !== 'npn');
  let V = [];
  for (let pass = 0; pass < 20; pass++) {
    const G = [...Array(size)].map((_, i) => { const row = Array(size+1).fill(0); row[i] = 1e-9; return row; });
    const R = (a,b,r) => { const g = 1/r; G[a][a]+=g; G[b][b]+=g; G[a][b]-=g; G[b][a]-=g; };
    const I = (into,out,i) => { G[into][size]+=i; G[out][size]-=i; };
    state.wires.forEach(w => R(id(w.a), id(w.b), 0.01));
    state.placed.forEach(c => links(c).forEach(([a,b]) => R(term(c,a), term(c,b), 0.01)));
    of('resistor').forEach(c => R(term(c,'a'), term(c,'b'), c.ohm || 220));
    of('motor').forEach(c => { const a = term(c,'a'), b = term(c,'b'); R(a,b,MOTOR.R); if (powered) I(a,b,MOTOR.K*(c.w || 0)/MOTOR.R); });
    stamp(of, R, I, term);
    // ideal transformer (winding loss), coupled only while the primary sees AC
    if (tran) tx.forEach((c, k) => coils(c, G, n + 2*k, size, term, R, dt));
    else tx.forEach((c, k) => {
      const [p1,p2,s1,s2] = ['p1','p2','s1','s2'].map(r => term(c,r)), j = n + k;
      // prefer explicit turns ratio; fall back to legacy mode presets
      const N = c.ratio != null ? c.ratio : (c.primary && c.secondary ? c.secondary / c.primary : RATIOS[c.mode || 0][1]);
      if (!c.live) { R(p1,p2,500); G[j][j] = 1; return; }
      R(p1,p2,2000);
      G[s1][j] += 1; G[s2][j] -= 1; G[p1][j] -= N; G[p2][j] += N;
      G[j][s1] += 1; G[j][s2] -= 1; G[j][p1] -= N; G[j][p2] += N; G[j][j] -= 1;
    });
    if (powered) {
      of('battery').forEach(c => { const p = term(c,'plus'), m = term(c,'minus'); R(p,m,1); I(p,m,c.volt || 9); });
      of('cap').forEach(c => {
        const a = term(c,'anode'), k = term(c,'cathode');
        const C = c.farad != null ? c.farad : (c.uf != null ? c.uf * 1e-6 : 0.0047);
        const g = C / dt;
        R(a, k, 1 / g); I(a, k, g * (c.v || 0));
      });
    }
    const drop = d => d.type === 'led' ? 2 : d.type === 'cc' ? 0.4 : 0.7;
    valves.forEach(d => {
      const a = term(d,'anode'), k = term(d,'cathode'), npn = d.type === 'npn';
      if (npn) R(a,k,1e6);                 // ties an unconnected base to the emitter, so it stays off
      if (!d.on) return;
      const rd = d.type === 'cc' ? 0.3 : 10; R(a,k,rd); I(a,k,drop(d)/rd);
      if (!npn) return;
      const c = term(d,'coll');
      if (d.sat) return R(c, k, tran ? 0.3 : 5);       // fully on: nearly a closed switch
      const g = BETA / rd;                             // part on: collector current = BETA x base current
      G[c][a] += g; G[c][k] -= g; G[k][a] -= g; G[k][k] += g;
      I(c, k, g * 0.7);
    });
    of('dcbulb').forEach(c => R(term(c,'a'), term(c,'b'), 100));
    of('acbulb').forEach(c => R(term(c,'a'), term(c,'b'), 1000));
    if (powered) of('inverter').forEach(c => {
      R(term(c,'plus'), term(c,'minus'), 100);
      const wave = tran ? Math.SQRT2 * Math.sin(2 * Math.PI * 50 * time) : phase;
      if (c.running) { const l = term(c,'l'), k = term(c,'n'); R(l,k,2); I(l,k,wave*230/2); }
    });
    if (powered && sim.probes.length === 2 && /^(da|aa)/.test(sim.meterMode)) R(id(sim.probes[0]), id(sim.probes[1]), 0.1);
    if (powered) of('arduino').forEach(b => {
      const g = term(b,'gnd'), src = (role, v, r) => { const p = term(b,role); R(p,g,r); if (v) I(p,g,v/r); };
      R(term(b,'vin'), g, 200);
      if (!b.on) return;
      src('v5', 5, 1);
      src('a0', 0, 1e6);
      for (let p = 2; p <= 13; p++) {
        const mode = b.modes[p];
        if (mode === 'OUTPUT') src('d'+p, b.out[p] > sim.pwmT ? 5 : 0, 25);
        else if (mode === 'INPUT_PULLUP') src('d'+p, 5, 20000);
        else src('d'+p, 0, 1e6);
      }
    });
    of('pot').forEach(c => { const r = c.ohm || 10000; R(term(c,'a'), term(c,'w'), r*c.turn + 1); R(term(c,'w'), term(c,'b'), r*(1-c.turn) + 1); });
    of('cc').forEach(c => {
      R(term(c,'pvm'), term(c,'bm'), 0.01); R(term(c,'bm'), term(c,'lm'), 0.01);
      if (c.loadOn !== false) R(term(c,'cathode'), term(c,'lp'), 0.05);
    });
    of('socket').forEach(c => { if (c.closed) R(term(c,'l'), term(c,'n'), 1000); });
    if (powered) of('solar').forEach(c => {
      const p = term(c,'plus'), m = term(c,'minus');
      if (c.sun > 0) { const r = 4 / c.sun; R(p,m,r); I(p,m,21 / r); } else R(p,m,1e6);
    });
    of('buzzer').forEach(c => R(term(c,'a'), term(c,'b'), 200));
    of('ldr').forEach(c => R(term(c,'a'), term(c,'b'), c.closed ? 100000 : 500));
    if (testA) I(id(testA), id(testB), 1);
    for (let c = 0; c < size; c++) {
      const cols = [];                              // skip the zeros: most of the matrix is empty
      for (let k = c; k <= size; k++) if (G[c][k]) cols.push(k);
      for (let r = 0; r < size; r++) if (r !== c && G[r][c]) {
        const f = G[r][c]/G[c][c];
        for (const k of cols) G[r][k] -= f*G[c][k];
      }
    }
    V = G.map((row,i) => row[size]/row[i]);
    let changed = settle(of, V, term);
    valves.forEach(d => {
      const next = V[term(d,'anode')] - V[term(d,'cathode')] > (d.type === 'led' ? 2 : d.type === 'cc' ? 0.4 : 0.7) + (d.type === 'npn' && d.on ? 0.0001 : 0);
      if (next !== d.on) { d.on = next; changed = true; }
      if (d.type !== 'npn') return;
      const c = term(d,'coll'), k = term(d,'cathode'), vce = V[c] - V[k];
      const ib = (V[term(d,'anode')] - V[k] - 0.7) / 10;
      const sat = d.on && (d.sat ? vce / (tran ? 0.3 : 5) <= BETA * ib + 1e-6 : vce < 0.2);
      if (sat !== !!d.sat) { d.sat = sat; changed = true; }
    });
    if (!changed) break;
  }
  if (tran) tx.forEach((c, k) => { c.i1 = V[n + 2*k]; c.i2 = V[n + 2*k + 1]; });   // coil currents carry over
  return V;
}

// Two coils on one core: v1 = L1 di1/dt + M di2/dt, v2 = M di1/dt + L2 di2/dt
function coils(c, G, j, size, term, R, h) {
  const N1 = c.primary || 100;
  const N2 = c.ratio != null ? N1 * c.ratio : (c.secondary || N1 * RATIOS[c.mode || 0][1]);
  const L1 = AL * N1 * N1, L2 = AL * N2 * N2, M = 0.995 * Math.sqrt(L1 * L2);
  const [p1,p2,s1,s2] = ['p1','p2','s1','s2'].map(r => term(c,r));
  [[p1,p2,j],[s1,s2,j+1]].forEach(([a,b,k]) => { G[a][k] += 1; G[b][k] -= 1; G[k][a] += 1; G[k][b] -= 1; });
  G[j][j] -= 0.005 * N1 + L1 / h;         G[j][j+1] -= M / h;
  G[j+1][j+1] -= 0.005 * N2 + L2 / h;     G[j+1][j] -= M / h;
  G[j][size] -= (L1 * (c.i1 || 0) + M * (c.i2 || 0)) / h;
  G[j+1][size] -= (M * (c.i1 || 0) + L2 * (c.i2 || 0)) / h;
  R(p1, p2, 20000);                       // core loss
}

function setLED(led, on, amps = 0) {
  if (!led) return;
  led.lit = on;
  led.dome.material.emissive.setHex(on ? led.dome.material.color.getHex() : 0x000000);
  const glow = on ? Math.min(1, amps / 0.02) : 0;
  led.dome.material.emissiveIntensity = glow * 6;
  led.light.intensity = glow * (led.type === 'led' ? 30 : 60);   // lit LEDs and bulbs now visibly light up the board
}
