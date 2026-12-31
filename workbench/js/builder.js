// Plans a circuit from a description, and works out how to repair one. Pure data: no screen or 3D code.
// A plan is { name, parts:[{type, ...values}], wires:[[[i,role],[j,role]]], note, code? }

const w = (a, ar, b, br) => [[a, ar], [b, br]];
const INPUT = { switch: ['a', 'b'], button: ['a', 'b'], resistor: ['a', 'b'], fuse: ['a', 'b'], dcbulb: ['a', 'b'], acbulb: ['a', 'b'], motor: ['a', 'b'], buzzer: ['a', 'b'], led: ['anode', 'cathode'], socket: ['l', 'n'] };
export const LOADS = ['led', 'dcbulb', 'acbulb', 'motor', 'buzzer', 'socket'];
const NUM = { a: 1, one: 1, single: 1, two: 2, pair: 2, both: 2, three: 3, four: 4 };

// ---------- circuit generator ----------
// spec: { source:'battery'|'sla'|'solar'|'mains', control:'none'|'switch'|'button'|'multiway'|'series'|'parallel'|'each',
//         switches:n, loads:[type…], series:bool, fuse:bool, volt }
export function compose(spec) {
  const parts = [], wires = [];
  const add = (type, values = {}) => parts.push({ type, ...values }) - 1;
  const join = (x, y) => wires.push(w(x[0], x[1], y[0], y[1]));
  let plus, minus, note = [];

  const mains = spec.loads.some(t => t === 'acbulb' || t === 'socket');
  const source = mains ? 'mains' : spec.source || 'battery';
  if (source === 'solar') {
    const pv = add('solar'), cc = add('cc'), bat = add('sla');
    join([pv, 'plus'], [cc, 'anode']); join([pv, 'minus'], [cc, 'pvm']);
    join([bat, 'plus'], [cc, 'cathode']); join([bat, 'minus'], [cc, 'bm']);
    plus = [cc, 'lp']; minus = [cc, 'lm'];
    note.push('The panel charges the battery and the loads run from LD+ and LD−.');
  } else if (source === 'mains') {
    const bat = add('sla'), inv = add('inverter');
    join([bat, 'plus'], [inv, 'plus']); join([bat, 'minus'], [inv, 'minus']);
    plus = [inv, 'l']; minus = [inv, 'n'];
    note.push('230 V comes from a 12 V battery and inverter. The switching is on the live side.');
  } else {
    const volt = source === 'sla' ? 12 : spec.volt || (spec.loads.every(t => t === 'led') && spec.loads.length < 3 ? 6 : 9);
    const bat = add(source === 'sla' ? 'sla' : 'battery', source === 'sla' ? {} : { volt });
    plus = [bat, 'plus']; minus = [bat, 'minus'];
  }

  let feed = plus;
  if (spec.fuse) { const f = add('fuse', { amp: mains ? 2 : 1 }); join(feed, [f, 'a']); feed = [f, 'b']; }

  const inline = type => { const s = add(type); join(feed, [s, 'a']); feed = [s, 'b']; };
  const n = Math.max(1, spec.switches || 1);
  if (spec.control === 'switch' || spec.control === 'button') inline(spec.control);
  else if (spec.control === 'series') for (let i = 0; i < n; i++) inline('switch');
  else if (spec.control === 'parallel') {
    const ids = Array.from({ length: n }, () => add('switch'));
    ids.forEach(s => join(feed, [s, 'a']));
    ids.slice(1).forEach(s => join([ids[0], 'b'], [s, 'b']));
    feed = [ids[0], 'b'];
  } else if (spec.control === 'multiway') {
    const first = add('switch2'); join(feed, [first, 'com']);
    let pair = [[first, 'l1'], [first, 'l2']];
    for (let i = 0; i < Math.max(0, n - 2); i++) {
      const x = add('inter'); join(pair[0], [x, 'a']); join(pair[1], [x, 'b']); pair = [[x, 'c'], [x, 'd']];
    }
    const last = add('switch2'); join(pair[0], [last, 'l1']); join(pair[1], [last, 'l2']);
    feed = [last, 'com'];
    note.push(`Any of the ${Math.max(2, n)} switches turns the light on or off.`);
  }

  // loads
  let returnTo = null, inSeries = feed;
  spec.loads.forEach(type => {
    let at = spec.series ? inSeries : feed;
    if (spec.control === 'each') { const s = add('switch'); join(feed, [s, 'a']); at = [s, 'b']; }
    if (type === 'led') { const r = add('resistor', { ohm: source === 'battery' && (spec.volt || 9) <= 9 ? 220 : 1000 }); join(at, [r, 'a']); at = [r, 'b']; }
    const id = add(type), [a, b] = INPUT[type];
    join(at, [id, a]);
    if (spec.series) inSeries = [id, b];
    else { join([id, b], returnTo || minus); returnTo ||= [id, b]; }
  });
  if (spec.series) join(inSeries, minus);

  if (['switch', 'series', 'parallel', 'multiway', 'each'].includes(spec.control)) note.push('Tap View project, then tap a switch to try it.');
  if (spec.control === 'button') note.push('Tap View project, then tap the button.');
  if (spec.loads.includes('socket')) note.push('Tap the socket to switch it on.');
  return { name: spec.name || 'Your circuit', parts, wires, note: note.join(' ') };
}

// ---------- known builds that the generator cannot make ----------
const fixed = (name, parts, wires, note, code) => ({ name, parts: parts.map(p => typeof p === 'string' ? { type: p } : p), wires, note, code });
const BLINK = `void setup() {
  pinMode(13, OUTPUT);
}

void loop() {
  digitalWrite(13, HIGH);
  delay(500);
  digitalWrite(13, LOW);
  delay(500);
}`;
export const KNOWN = {
  transistor: () => fixed('Transistor switch', [{ type: 'battery', volt: 9 }, 'button', { type: 'resistor', ohm: 1000 }, { type: 'resistor', ohm: 220 }, 'led', 'npn'],
    [w(0,'plus',1,'a'), w(1,'b',2,'a'), w(2,'b',5,'anode'), w(0,'plus',3,'a'), w(3,'b',4,'anode'), w(4,'cathode',5,'coll'), w(5,'cathode',0,'minus')],
    'Tap View project, then the button. A small base current switches the LED.'),
  night: () => fixed('Automatic night light', [{ type: 'battery', volt: 9 }, { type: 'resistor', ohm: 10000 }, 'ldr', { type: 'resistor', ohm: 220 }, 'led', 'npn'],
    [w(0,'plus',1,'a'), w(1,'b',5,'anode'), w(5,'anode',2,'a'), w(2,'b',0,'minus'), w(0,'plus',3,'a'), w(3,'b',4,'anode'), w(4,'cathode',5,'coll'), w(5,'cathode',0,'minus')],
    'Tap View project, then tap the light sensor to cover it. The LED comes on in the dark.'),
  blink: () => fixed('Arduino blink', [{ type: 'battery', volt: 9 }, 'arduino', { type: 'resistor', ohm: 220 }, 'led'],
    [w(0,'plus',1,'vin'), w(0,'minus',1,'gnd'), w(1,'d13',2,'a'), w(2,'b',3,'anode'), w(3,'cathode',1,'gnd2')],
    'I have put the blink code in the editor. Open Code and tap Upload.', BLINK),
  consumer: () => fixed('Consumer unit and socket', ['sla', 'inverter', 'cu', 'jbox', 'socket'],
    [w(0,'plus',1,'plus'), w(0,'minus',1,'minus'), w(1,'l',2,'lin'), w(1,'n',2,'nin'), w(2,'l1',3,'live1'), w(2,'nb',3,'neutral'), w(2,'eb',3,'earth'), w(3,'live2',4,'l'), w(3,'neutral',4,'n'), w(3,'earth',4,'e')],
    'Tap View project, then tap the socket to plug in a lamp. This simulator has no earth supply, so E IN is left open.'),
  solarInverter: () => fixed('Solar with inverter', ['solar', 'cc', 'sla', 'dcbulb', 'inverter', 'acbulb'],
    [w(0,'plus',1,'anode'), w(0,'minus',1,'pvm'), w(2,'plus',1,'cathode'), w(2,'minus',1,'bm'), w(1,'lp',3,'a'), w(1,'lm',3,'b'), w(2,'plus',4,'plus'), w(2,'minus',4,'minus'), w(4,'l',5,'a'), w(4,'n',5,'b')],
    'The DC lamp runs from the controller and the AC bulb from the inverter.'),
};

// ---------- 555 timer and logic gates ----------
const GATE = ['AND', 'OR', 'NOT', 'NAND', 'NOR', 'XOR'];   // same order as the gate part's modes
KNOWN.gate = (mode = 0) => {
  const name = GATE[mode], inputs = name === 'NOT' ? ['a'] : ['a', 'b'], n = inputs.length;
  const parts = [{ type: 'battery', volt: 9 }, ...inputs.map(() => 'switch'), { type: 'gate', mode }, { type: 'resistor', ohm: 220 }, 'led'];
  const g = n + 1, r = n + 2, led = n + 3;
  return fixed(`${name} gate`, parts, [w(0,'plus',g,'vcc'), w(0,'minus',g,'gnd'),
    ...inputs.flatMap((pin, i) => [w(0,'plus',i + 1,'a'), w(i + 1,'b',g,pin)]),
    w(g,'y',r,'a'), w(r,'b',led,'anode'), w(led,'cathode',0,'minus')],
    `Tap View project, then the switch${n > 1 ? 'es' : ''}. The LED shows the ${name} output.`);
};
KNOWN.blinker = () => fixed('555 blinker', [{ type: 'battery', volt: 9 }, 'ne555', { type: 'resistor', ohm: 10000 }, { type: 'resistor', ohm: 10000 }, { type: 'cap', uf: 100 }, { type: 'resistor', ohm: 220 }, 'led'],
  [w(0,'plus',1,'vcc'), w(0,'plus',1,'rst'), w(0,'minus',1,'gnd'), w(0,'plus',2,'a'), w(2,'b',1,'dis'), w(1,'dis',3,'a'), w(3,'b',1,'thr'), w(1,'thr',1,'trig'),
   w(1,'thr',4,'anode'), w(4,'cathode',0,'minus'), w(1,'out',5,'a'), w(5,'b',6,'anode'), w(6,'cathode',0,'minus')],
  'The LED blinks by itself, about once every two seconds.');
KNOWN.delay = () => fixed('555 delay timer', [{ type: 'battery', volt: 9 }, 'button', 'ne555', { type: 'resistor', ohm: 10000 }, { type: 'resistor', ohm: 100000 }, { type: 'cap', uf: 47 }, { type: 'resistor', ohm: 220 }, 'led'],
  [w(0,'plus',2,'vcc'), w(0,'plus',2,'rst'), w(0,'minus',2,'gnd'), w(0,'plus',3,'a'), w(3,'b',2,'trig'), w(2,'trig',1,'a'), w(1,'b',0,'minus'),
   w(0,'plus',4,'a'), w(4,'b',2,'thr'), w(2,'thr',2,'dis'), w(2,'thr',5,'anode'), w(5,'cathode',0,'minus'), w(2,'out',6,'a'), w(6,'b',7,'anode'), w(7,'cathode',0,'minus')],
  'Tap View project, then the button. The LED stays on for about 5 seconds, then turns off.');

// ---------- reading a description ----------
const BUILD = /\b(build|make|create|construct|assemble|set ?up|wire up|design|put together|i want|i need|give me|can you (do|wire))\b/i;
const HOWTO = /^\s*(how (do|can|should) (i|you|we)|how to|what|why|where|when|is|are|does)\b/i;
const UNSUPPORTED = /\b(relay|servo|speaker|radio|dimm?(er|ing)|fade|motion|pir|temperature|thermostat|charger|amplifier|traffic|counter|bluetooth|wifi|reverse|reversing|water|moisture|gas|smoke|alarm|sensor|h.?bridge|pwm|ultrasonic|display|keypad|lcd|seven segment|7.?segment|capacitor|transformer|diode|zener|rectifier)\b/i;

export const isBuildRequest = q => BUILD.test(q) && !HOWTO.test(q);

export function plan(q) {
  const s = ' ' + q.toLowerCase().replace(/[’']/g, '').replace(/-/g, ' ').replace(/\s+/g, ' ') + ' ';
  const has = re => re.test(s);
  const known = key => ({ plan: KNOWN[key]() });
  if (has(/night ?light|dark (sensor|detector|light)|(comes? on|turns? on|light).*(dark|night)|automatic (night|street) ?light|street ?light/)) return known('night');
  if (has(/transistor/)) return known('transistor');
  if (has(/arduino/) && has(/blink|flash/)) return known('blink');
  if (has(/consumer unit|fuse box/)) return known('consumer');
  if (has(/solar/) && has(/inverter/)) return known('solarInverter');
  const gate = s.match(/\b(nand|nor|xor)\b|\b(and|or|not) gate\b|\blogic gate\b/);
  if (gate) return { plan: KNOWN.gate(Math.max(0, GATE.indexOf((gate[1] || gate[2] || 'and').toUpperCase()))) };
  if (!has(/arduino/) && has(/\b555\b|timer|delay|blink|flash/)) return known(has(/blink|flash|astable/) ? 'blinker' : 'delay');
  const no = s.match(UNSUPPORTED);
  if (no || has(/arduino/)) return { unsupported: no ? no[0] : 'that Arduino project' };

  const loads = [];
  const count = re => { let total = 0; for (const m of s.matchAll(re)) total += NUM[m[1]] || +m[1] || (m[3] ? 2 : 1); return Math.min(total, 4); };
  const N = '(?:\\b(\\d|a|one|single|two|pair of|both|three|four) )?(?:\\w+ )??';
  const find = (type, words) => { const n = count(new RegExp(N + `\\b(${words})(s)?\\b`, 'g')); for (let i = 0; i < n; i++) loads.push(type); };
  // "light switch" is a switch, not a light
  const t = s.replace(/light switch/g, 'switch');
  const scan = (type, words) => { const keep = t.match(new RegExp(words, 'g')); if (keep) find(type, words); };
  scan('led', 'leds?|indicator');
  scan('socket', 'socket|outlet');
  scan('motor', 'motor|fan|pump');
  scan('buzzer', 'buzzer|bell|doorbell');
  const mains = /\b(mains|230 ?v|240 ?v|ac)\b/.test(t);
  const staircase = /staircase|stair ?case|stairs?\b|stairway|corridor|hallway|two places|2 places|two locations|either (switch|end)|both ends|three places|3 places|\b[23] ?way\b|two way|three way|intermediate/.test(t);
  if (/\b(bulb|lamp)s?\b/.test(t) || (/\blights?\b/.test(t) && !loads.includes('led'))) {
    const n = count(new RegExp(N + '\\b(bulb|lamp|light)(s)?\\b(?! (switch|sensor))', 'g')) || 1;
    for (let i = 0; i < Math.min(n, 4); i++) loads.push(mains ? 'acbulb' : 'dcbulb');
  }
  if (!loads.length && staircase) loads.push(mains ? 'acbulb' : 'dcbulb');
  if (!loads.length) return { unclear: true };

  let switches = 1, m = t.match(/\b(\d|two|three|four) (\w+ )?(switches|places|locations|floors|points)/);
  if (m) switches = Math.min(NUM[m[1]] || +m[1], 4);
  let control = 'switch';
  if (staircase) { control = 'multiway'; switches = Math.max(switches, /three (places|way)|3 (places|way)|intermediate/.test(t) ? 3 : 2); }
  else if (/no switch|without (a )?switch|always on/.test(t)) control = 'none';
  else if (/each (with|has)|own switch|separate(ly)?|independent/.test(t)) control = 'each';
  else if (switches > 1) control = /\b(or|either|any|parallel switch)/.test(t) ? 'parallel' : 'series';
  else if (/button|press|doorbell|door bell/.test(t)) control = 'button';

  const name = control === 'multiway' ? 'Staircase light' : /door ?bell/.test(t) ? 'Door bell' : undefined;
  const volt = t.match(/\b(1\.5|3|6|9|12) ?v(olts?)?\b/);
  return { plan: compose({
    name, loads: loads.slice(0, 4), control, switches,
    source: /solar/.test(t) ? 'solar' : mains ? 'mains' : /12 ?v|sla/.test(t) ? 'sla' : 'battery',
    series: /in series/.test(t) && !/parallel/.test(t), fuse: /\bfuse/.test(t), volt: volt && +volt[1] < 12 ? +volt[1] : undefined,
  }) };
}

// ---------- repair ----------
// circuit: { parts:[{type, volt, ohm, blown, closed, sun}], wires:[[[i,role],[j,role]]] }
// Returns { plan target, keep, remove:[wire index], add:[wire], newParts:[part], values:[{i,key,value}] } or { cannot }.
const key = ([i, r]) => i + '.' + r;
const BASIC = ['battery', 'sla', 'solar', 'cc', 'inverter', 'fuse', 'switch', 'button', 'switch2', 'inter', 'resistor', ...LOADS];

// which known shape do the parts on the board make?
function templateFor(types, parts) {
  const n = t => types.filter(x => x === t).length;
  if (n('gate') === 1) return KNOWN.gate(parts.find(p => p.type === 'gate').mode || 0);
  if (n('ne555') === 1) return n('button') ? KNOWN.delay() : KNOWN.blinker();
  if (n('arduino') === 1 && n('led') === 1) return KNOWN.blink();
  if (n('npn') === 1 && n('ldr') === 1) return KNOWN.night();
  if (n('npn') === 1 && n('button') === 1) return KNOWN.transistor();
  if (n('cu') && n('jbox') && n('socket')) return KNOWN.consumer();
  if (n('solar') && n('inverter') && n('acbulb') && n('dcbulb')) return KNOWN.solarInverter();
  if (types.some(t => !BASIC.includes(t) && t !== 'node')) return null;

  const loads = types.filter(t => LOADS.includes(t));
  if (!loads.length) return null;
  const mains = loads.some(t => t === 'acbulb' || t === 'socket');
  if (mains && loads.some(t => t !== 'acbulb' && t !== 'socket')) return null;
  const multi = n('switch2') + n('inter') > 0;
  if (multi && (n('switch') || n('button'))) return null;
  const control = multi ? 'multiway' : n('button') ? 'button' : n('switch') > 1 ? (n('switch') === loads.length ? 'each' : 'series') : n('switch') ? 'switch' : 'none';
  return compose({
    loads, control, switches: multi ? Math.max(2, n('switch2') + n('inter')) : n('switch'), fuse: n('fuse') > 0,
    source: n('solar') || n('cc') ? 'solar' : mains || n('inverter') ? 'mains' : n('sla') ? 'sla' : 'battery',
  });
}

// pair each part of the plan with a part on the board, adding the missing ones
function match(target, parts) {
  const used = new Set(), newParts = [];
  const map = target.parts.map(want => {
    const off = p => Math.abs(Math.log((p.ohm || 1) / (want.ohm || p.ohm || 1)));
    let i = parts.map((p, k) => k).filter(k => !used.has(k) && parts[k].type === want.type).sort((a, b) => off(parts[a]) - off(parts[b]))[0] ?? -1;
    // a 9 V and a 12 V battery can stand in for each other
    if (i < 0 && (want.type === 'battery' || want.type === 'sla')) i = parts.findIndex((p, k) => !used.has(k) && (p.type === 'battery' || p.type === 'sla'));
    if (i < 0) { i = parts.length + newParts.length; newParts.push({ ...want }); }
    used.add(i);
    return i;
  });
  const extra = parts.map((p, i) => i).filter(i => !used.has(i) && parts[i].type !== 'node');
  return { map, newParts, extra };
}

// compare the wires on the board with the wires wanted, keeping every one that is already right
function diff(current, wanted) {
  const finder = () => {
    const up = new Map();
    const find = k => { if (!up.has(k)) up.set(k, k); while (up.get(k) !== k) k = up.get(k); return k; };
    return { find, join: (a, b) => up.set(find(a), find(b)) };
  };
  const goal = finder(), have = finder(), remove = [], add = [];
  wanted.forEach(([a, b]) => goal.join(key(a), key(b)));
  current.forEach(([a, b], i) => {
    const x = key(a), y = key(b);
    if (goal.find(x) !== goal.find(y) || have.find(x) === have.find(y)) remove.push(i);
    else have.join(x, y);
  });
  wanted.forEach(wire => {
    const x = key(wire[0]), y = key(wire[1]);
    if (have.find(x) !== have.find(y)) { add.push(wire); have.join(x, y); }
  });
  return { remove, add, cost: remove.length + add.length };
}

// Many wirings are equally good (ends of a switch, order of parts in series). Find the one closest to the user's.
function closest(current, wanted, types, ohms) {
  const swap = (list, i, a, b) => list.map(wire => wire.map(([p, r]) => p === i && (r === a || r === b) ? [p, r === a ? b : a] : [p, r]));
  const trade = (list, i, j) => list.map(wire => wire.map(([p, r]) => [p === i ? j : p === j ? i : p, r]));
  const moves = [];
  const series = ['switch', 'button', 'fuse', 'resistor'];
  types.forEach((t, i) => {
    if (['switch', 'button', 'fuse', 'resistor', 'dcbulb', 'acbulb', 'motor'].includes(t)) moves.push(l => swap(l, i, 'a', 'b'));
    types.forEach((u, j) => {
      if (j <= i) return;
      if ((t === u && ohms[i] === ohms[j]) || (series.includes(t) && series.includes(u))) moves.push(l => trade(l, i, j));
    });
    if (t === 'switch2') types.forEach((u, j) => { if (u === 'switch2' && j > i) moves.push(l => swap(swap(l, i, 'l1', 'l2'), j, 'l1', 'l2')); });
  });
  let best = { wanted, ...diff(current, wanted) };
  for (let improved = true; improved && best.cost;) {
    improved = false;
    for (const move of moves) {
      const next = move(best.wanted), d = diff(current, next);
      if (d.cost < best.cost) { best = { wanted: next, ...d }; improved = true; }
    }
  }
  return best;
}

export function repair(circuit) {
  const { parts, wires } = circuit;
  const target = templateFor(parts.map(p => p.type), parts);
  if (!target) return { cannot: true };
  const { map, newParts, extra } = match(target, parts);
  if (extra.length) return { cannot: true, extra: extra.map(i => parts[i].type) };
  const wanted = target.wires.map(wire => wire.map(([i, r]) => [map[i], r]));
  const all = [...parts, ...newParts];
  const found = closest(wires, wanted, all.map(p => p.type), all.map(p => p.ohm));

  const values = [];
  target.parts.forEach((want, t) => {
    const i = map[t], p = all[i];
    if (i >= parts.length) return;
    if (p.type === 'battery' && p.volt < 6) values.push({ i, key: 'volt', value: want.volt || 9 });
    if (p.type === 'resistor' && want.ohm && (p.ohm > want.ohm * 5 || p.ohm < Math.min(100, want.ohm))) values.push({ i, key: 'ohm', value: want.ohm });
    if (p.type === 'fuse' && p.blown) values.push({ i, key: 'blown', value: false });
    if (p.type === 'solar' && p.sun === 0) values.push({ i, key: 'sun', value: 1 });
  });
  return { remove: found.remove, add: found.add, newParts, values, code: target.code, name: target.name };
}

// ---------- what does the person want? many words, one meaning ----------
const SYNONYMS = [
  ['build', /\b(wire ?up|hook ?up|set ?up|rig ?up|put together|put up|knock up|connect up|construct|assemble|create|design|generate|produce|prototype|implement|prepare|develop|draw|make)\b/g],
  ['add', /\b(attach|include|insert|append|install|plug in|throw in|stick in|bring in|introduce|connect|fit|put)\b/g],
  ['fix', /\b(repair|correct|solve|sort out|troubleshoot|mend|rectify|resolve|debug and fix)\b/g],
  ['check', /\b(test|diagnose|debug|inspect|verify|examine|review|look over|go through)\b/g],
  ['undo', /\b(revert|reverse that|take (that|it) back|go back|roll back|cancel that)\b/g],
];
export const normalise = q => SYNONYMS.reduce((s, [word, re]) => s.replace(re, word), q.toLowerCase().replace(/[’']/g, '').replace(/-/g, ' '));

// ---------- adding parts to the circuit already on the board ----------
const PART_WORDS = [
  ['inter', /intermediate( switch)?/], ['switch2', /(2|two) ?way( switch)?/], ['button', /(push |press )?button|press switch|push switch/],
  ['switch', /switch(es)?/], ['fuse', /fuse/], ['resistor', /resistors?/], ['led', /leds?|indicator( light)?/],
  ['buzzer', /buzzers?|bell|beeper|sounder/], ['motor', /motors?|fan|pump/], ['socket', /socket|outlet/], ['bulb', /bulbs?|lamps?|lights?/],
];
const SERIES = ['switch', 'button', 'fuse', 'resistor'];

export function parseAdd(q) {
  let s = normalise(q);
  // "… to the motor" says where it goes, not what to add
  let target;
  s = s.replace(/\b(?:to|for|before|on|with) (?:the|my|this|that) (led|bulb|lamp|light|motor|fan|buzzer|bell|socket)s?\b/, (m, t) => { target = PART_WORDS.find(([, re]) => re.test(t))[0]; return ''; });
  const items = [];
  for (const [type, re] of PART_WORDS) {
    const m = s.match(new RegExp(`(?:\\b(\\d|two|three|another|a|an|one) (?:more )?(?:\\w+ )??)?\\b(?:${re.source})\\b`));
    if (!m) continue;
    for (let i = 0; i < Math.min(NUM[m[1]] || +m[1] || 1, 3); i++) items.push(type);
    s = s.replace(m[0], ' ');
  }
  return { items, target };
}

export function extend(circuit, items, target) {
  const parts = circuit.parts.map(p => ({ ...p }));
  let wires = circuit.wires.map((wire, id) => ({ wire, id }));
  const removed = [], newParts = [];
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const add = (type, values = {}) => { newParts.push({ type, ...values }); return parts.push({ type, ...values }) - 1; };
  const join = (a, b) => wires.push({ wire: [a, b] });
  const cut = gone => { wires = wires.filter(x => x !== gone); if (gone.id !== undefined) removed.push(gone.id); };
  const next = t => wires.filter(x => x.wire.some(e => same(e, t))).map(x => ({ x, other: same(x.wire[0], t) ? x.wire[1] : x.wire[0] }));
  const find = (...types) => parts.findIndex(p => types.includes(p.type));

  // where the power comes out
  const supply = () => {
    const inv = find('inverter'), cc = find('cc'), bat = find('battery', 'sla');
    if (inv >= 0) return { plus: [inv, 'l'], minus: [inv, 'n'], mains: true };
    if (cc >= 0) return { plus: [cc, 'lp'], minus: [cc, 'lm'] };
    return bat >= 0 ? { plus: [bat, 'plus'], minus: [bat, 'minus'] } : null;
  };
  const power = supply();
  if (!power) return { cannot: 'There is no power source on the board yet.' };

  // put a two-terminal part in the lead going into terminal t
  const insert = (type, t, fromSource) => {
    const links = next(t);
    if (!links.length) return false;
    links.forEach(l => cut(l.x));
    links.slice(1).forEach(l => join(links[0].other, l.other));
    const id = add(type, type === 'resistor' ? { ohm: 220 } : type === 'fuse' ? { amp: power.mains ? 2 : 1 } : {});
    join(fromSource ? t : links[0].other, [id, 'a']);
    join([id, 'b'], fromSource ? links[0].other : t);
    return true;
  };

  for (let item of items) {
    const twoWay = parts.map((p, i) => p.type === 'switch2' ? i : -1).filter(i => i >= 0);
    // one more switch on a staircase light means an intermediate switch
    if (['switch', 'switch2', 'inter'].includes(item) && twoWay.length === 2) {
      const [first] = twoWay;
      const l1 = next([first, 'l1']), l2 = next([first, 'l2']);
      if (l1.length !== 1 || l2.length !== 1) return { cannot: 'I could not find the two wires between your 2-way switches.' };
      const x = add('inter');
      [[l1[0], 'l1', 'a', 'c'], [l2[0], 'l2', 'b', 'd']].forEach(([l, from, inPin, outPin]) => { cut(l.x); join([first, from], [x, inPin]); join([x, outPin], l.other); });
      continue;
    }
    if (item === 'switch2' || item === 'inter') return { cannot: 'A 2-way or intermediate switch only works in a staircase circuit. Ask me to build a staircase light first.' };

    if (SERIES.includes(item)) {
      const at = target && parts.findIndex(p => p.type === target || (target === 'bulb' && /bulb/.test(p.type)));
      if (target && at < 0) return { cannot: `I can't find a ${target} on your board.` };
      const ok = target ? insert(item, [at, INPUT[parts[at].type][0]]) : insert(item, power.plus, true);
      if (!ok) return { cannot: 'That part of the circuit is not wired yet. Ask me to fix it first.' };
      continue;
    }

    // a new load goes across the same two points as the load already there
    if (item === 'bulb') item = power.mains ? 'acbulb' : 'dcbulb';
    if ((item === 'acbulb' || item === 'socket') !== !!power.mains) return { cannot: power.mains ? `A ${item} can't run from the 230 V side.` : 'That needs 230 V mains, and this circuit is low voltage.' };
    let feed = power.plus, back = power.minus;
    const old = parts.findIndex((p, i) => LOADS.includes(p.type) && i < circuit.parts.length);
    if (old >= 0) {
      const [inPin, outPin] = INPUT[parts[old].type];
      feed = [old, inPin]; back = [old, outPin];
      const r = next(feed).find(l => parts[l.other[0]].type === 'resistor');
      if (r) feed = [r.other[0], r.other[1] === 'a' ? 'b' : 'a'];
    }
    if (item === 'led') { const res = add('resistor', { ohm: (parts[find('battery')]?.volt || 12) <= 9 ? 220 : 1000 }); join(feed, [res, 'a']); feed = [res, 'b']; }
    const id = add(item), [a, b] = INPUT[item];
    join(feed, [id, a]); join([id, b], back);
  }
  return { newParts, remove: removed, add: wires.filter(x => x.id === undefined).map(x => x.wire), values: [], added: items };
}
