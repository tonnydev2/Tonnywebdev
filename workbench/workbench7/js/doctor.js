// Finds out why a circuit is not working. Pure function: no screen or 3D code, so it can be tested.
export const NAME = { ne555:'555 timer', cap:'Capacitor', gate:'Logic gate', cc:'Charge controller', inverter:'Inverter', npn:'Transistor', ldr:'Light sensor', arduino:'Arduino', jbox:'Joint box', battery:'Battery', sla:'12V battery', solar:'Solar module', led:'LED', dcbulb:'DC bulb', acbulb:'AC bulb', motor:'Motor', buzzer:'Buzzer', socket:'Socket', switch:'Switch', switch2:'2-way switch', inter:'Intermediate switch', button:'Push button', resistor:'Resistor', diode:'Diode', fuse:'Fuse', cu:'Consumer unit' };
const LOADS = { led:['anode','cathode'], dcbulb:['a','b'], acbulb:['a','b'], motor:['a','b'], buzzer:['a','b'], socket:['l','n'] };
const SOURCES = { battery:['plus','minus'], sla:['plus','minus'], solar:['plus','minus'], inverter:['l','n'], transformer:['s1','s2'], cu:['lin','nin'] };
const COMPLEX = ['arduino','cc','npn','gate','ne555','keypad','kbc','mdisplay','seg7'];
const AC = ['inverter','transformer','cu'];

export function diagnose({ placed, wires, nodes, volts }, links) {
  if (!placed.length) return 'The board is empty. Add a battery, a load such as an LED, and wires, then ask me again.';
  const label = c => { const same = placed.filter(x => x.type === c.type); return (NAME[c.type] || c.type) + (same.length > 1 ? ' ' + (same.indexOf(c) + 1) : ''); };
  const node = (c, r) => nodes.find(n => n.component === c && n.role === r);

  // nets: everything joined by wires, or inside a part (closed switches)
  const nets = closeAll => {
    const up = new Map(nodes.map(n => [n, n]));
    const find = n => { while (up.get(n) !== n) n = up.get(n); return n; };
    const join = (a, b) => { if (a && b) up.set(find(a), find(b)); };
    wires.forEach(w => join(w.a, w.b));
    placed.forEach(c => {
      let pairs = links(c);
      if (closeAll && ['switch','button'].includes(c.type)) pairs = [['a','b']];
      if (closeAll && c.type === 'switch2') pairs = [['com','l1'],['com','l2']];
      if (closeAll && c.type === 'inter') pairs = [['a','c'],['b','d'],['a','d']];
      pairs.forEach(([a, b]) => join(node(c, a), node(c, b)));
    });
    return find;
  };

  // can current get from one terminal to another, without going through the part being tested?
  const reaches = (from, to, skip, closeAll, anyWay) => {
    const net = nets(closeAll), edges = [];
    placed.forEach(c => {
      if (c === skip) return;
      const e = (a, b, oneWay) => { const x = node(c, a), y = node(c, b); if (!x || !y) return; edges.push([net(x), net(y)]); if (!oneWay || anyWay) edges.push([net(y), net(x)]); };
      if (c.type === 'led' || c.type === 'diode') e('anode', 'cathode', true);
      else if (c.type === 'zener') e('anode', 'cathode');
      else if (c.type === 'fuse') { if (!c.blown || closeAll) e('a', 'b'); }
      else if (['resistor','dcbulb','acbulb','motor','buzzer'].includes(c.type)) e('a', 'b');
      else if (c.type === 'pot') { e('a', 'w'); e('w', 'b'); }
    });
    const seen = new Set([net(from)]), todo = [net(from)];
    while (todo.length) { const at = todo.pop(); edges.forEach(([a, b]) => { if (a === at && !seen.has(b)) { seen.add(b); todo.push(b); } }); }
    return seen.has(net(to));
  };

  const out = [], sources = placed.filter(c => SOURCES[c.type]), loads = placed.filter(c => LOADS[c.type]);
  if (!sources.length && !placed.some(c => c.type === 'arduino')) return 'There is no power source. Add a battery (or another supply), then wire it in a loop.';
  if (!wires.length) return 'Nothing is wired yet. Join each part into a loop from the supply + back to −.';

  const net = nets(false);
  for (const s of sources) {
    const [p, m] = SOURCES[s.type].map(r => node(s, r));
    if (p && m && net(p) === net(m)) return `⚠ Short circuit: ${label(s)} has its two terminals joined with no load in between. Remove that wire first.`;
  }
  placed.filter(c => c.type === 'fuse' && c.blown).forEach(c => out.push(`${label(c)} is blown. Fix the cause, then replace it in View project.`));
  if (!loads.length) out.push('There is no load (LED, bulb, motor or buzzer), so there is nothing to switch on.');

  let working = 0;
  for (const c of loads) {
    const on = c.type === 'motor' ? Math.abs(c.w || 0) > 5 : c.type === 'buzzer' ? c.sounding : c.lit;
    if (on) { working++; continue; }
    const name = label(c), [a, b] = LOADS[c.type].map(r => node(c, r));
    const loose = [a, b].filter(n => n && !wires.some(w => w.a === n || w.b === n));
    if (loose.length) { out.push(`${name}: the ${loose.map(n => n.role).join(' and ')} terminal has no wire on it.`); continue; }
    if (net(a) === net(b)) { out.push(`${name}: both sides are joined together, so current goes around it. Remove the bypass wire.`); continue; }
    const tests = closeAll => sources.map(s => {
      const [p, m] = SOURCES[s.type].map(r => node(s, r));
      const forward = reaches(p, a, c, closeAll) && reaches(b, m, c, closeAll);
      const back = reaches(p, b, c, closeAll) && reaches(a, m, c, closeAll);
      return { s, forward, back, either: forward || back };
    });
    const now = tests(false);
    const polar = c.type === 'led';
    const good = now.find(t => polar && !AC.includes(t.s.type) ? t.forward : t.either);
    if (good) {
      const v = Math.abs((volts[nodes.indexOf(a)] || 0) - (volts[nodes.indexOf(b)] || 0));
      const ac = AC.includes(good.s.type);
      if (c.type === 'acbulb' && !ac) out.push(`${name}: it needs 230 V mains, but it is fed by ${label(good.s)}. Use an inverter or a DC bulb.`);
      else if (c.type === 'led' && ac) out.push(`${name}: it is on AC. Power it from a DC supply.`);
      else out.push(`${name}: the loop is complete but only about ${v.toFixed(1)} V reaches it. Raise the supply, or check for parts in series or a large resistor taking the voltage.`);
    } else if (polar && now.some(t => t.back)) out.push(`${name}: it is the wrong way round. Swap the wires so the anode faces + and the cathode faces −.`);
    else if (tests(true).some(t => t.either)) {
      const open = placed.filter(x => ['switch','button','switch2','inter'].includes(x.type)).map(label);
      if (polar && !tests(true).some(t => t.forward)) out.push(`${name}: it is also the wrong way round. The anode should face + and the cathode −.`);
      out.push(`${name}: the path is broken at a switch. Check ${open.join(', ') || 'the fuse'} in View project.`);
    } else if (sources.some(s => SOURCES[s.type].map(r => node(s, r)).some((t, i) => reaches(t, a, c, true, true) || reaches(t, b, c, true, true)))) {
      const s = sources[0], [p, m] = SOURCES[s.type].map(r => node(s, r));
      const toP = [a, b].some(x => reaches(p, x, c, true, true)), toM = [a, b].some(x => reaches(x, m, c, true, true));
      out.push(`${name}: the loop is open. ${!toP ? `Neither side reaches ${label(s)} +.` : !toM ? `Neither side reaches ${label(s)} −.` : 'Check that each diode faces the right way and both sides have their own path to the supply.'}`);
    } else out.push(`${name}: it is not connected to the supply at all.`);
  }
  placed.filter(c => c.type === 'led').forEach(c => { if (c.lit && !placed.some(x => x.type === 'resistor')) out.push(`${label(c)} is lit but has no resistor. Add one to protect it.`); });
  if (placed.some(c => COMPLEX.includes(c.type))) out.push('Note: I only partly check chips, Arduino, transistors and controllers. Check their power and ground pins too.');
  if (!out.length) return working ? 'I found no fault. Your loads are working.' : 'I could not find a fault I know how to detect.';
  return 'Here is what I found:\n• ' + out.join('\n• ');
}
