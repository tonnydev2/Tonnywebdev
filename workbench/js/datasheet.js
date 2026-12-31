// Datasheet mode: the parts tray opens, and tapping an item shows its manual instead of picking it up.
import { $, setStatus } from './ui.js';
import { clearSelection } from './workbench.js';
import { showBox } from './toolbox.js';
import { restore } from './projects.js';
import { state } from './state.js';
import { X, EX } from './datasheetExtra.js';

// id: [name, what it does, terminals, how to use, hook-up picture (tray icons), example photo]
const M = {
  battery: ['Battery', 'DC supply: 1.5, 3, 6, 9 or 12 V.', '+ and −', 'Pick the voltage, place it, and complete a loop from + to −. Never join + straight to −.', 'battery switch dcbulb', 'first-light'],
  sla: ['12V battery', 'Larger 12 V, 7 Ah battery for solar and inverter builds.', '+ and −', 'Connect to BAT+/BAT− on the charge controller, or +/− on the inverter.', 'solar cc battery', 'solar-inverter'],
  led: ['LED', 'Small light that passes current one way. Drops about 2 V.', 'Red node is +, blue node is −', 'Always put a resistor (220 Ω or more) in series.', 'battery resistor led'],
  dcbulb: ['DC bulb (9V)', 'Filament lamp for low-voltage DC.', 'Two ends, either way round', 'Gets brighter up to 9 V. Much higher voltage is unsafe for it.', 'battery switch dcbulb', 'parallel-lamps'],
  acbulb: ['AC bulb (230V)', 'Mains lamp.', 'Two ends', 'Feed it from the inverter L and N, or a mains supply in your build.', 'battery inverter acbulb', 'solar-inverter'],
  switch: ['1-way switch', 'Opens or closes one path.', 'A and B', 'Wire it in series. With no tool in hand, tap it to flip.', 'battery switch dcbulb', 'first-light'],
  switch2: ['2-way switch', 'Sends COM to either L1 or L2.', 'COM, L1, L2', 'For staircase lighting, link L1–L1 and L2–L2 between two of them. Tap to flip.', 'battery switch2 switch2 dcbulb', 'staircase-light'],
  inter: ['Intermediate switch', 'Passes two wires straight or crossed. Adds a third switching point.', 'A, B, C, D', 'Put it between two 2-way switches: their L1/L2 go to A/B and C/D. Tap to flip.', 'switch2 inter switch2', 'staircase-light'],
  button: ['Push button', 'Closes only briefly when tapped.', 'A and B', 'Wire it in series, for example with a buzzer as a door bell.', 'battery button buzzer', 'door-bell'],
  ldr: ['Light sensor', 'Low resistance in light, high in the dark.', 'A and B', 'Tap it to cover or uncover it.', 'battery ldr led'],
  resistor: ['Resistor', 'Limits current. 10 Ω to 100 kΩ.', 'Two ends, either way round', 'Pick a value, then place it in series with the part to protect.', 'battery resistor led'],
  diode: ['Diode', 'Passes current one way. Drops about 0.7 V.', 'A+ (anode), K− (cathode)', 'Current flows from A to K. Use four as a bridge rectifier.', 'battery diode dcbulb'],
  zener: ['Zener diode', 'Holds a set voltage (3.3 to 15 V) when reversed.', 'A (anode), K (cathode)', 'Join K towards + through a resistor and A to −. Take the output across it.', 'battery resistor zener'],
  cap: ['Capacitor', 'Stores charge. 10 µF to 10 mF.', '+ and −', 'Put it across a supply to smooth it, keeping + on the positive side.', 'battery diode cap'],
  pot: ['Potentiometer', 'Adjustable resistor, 1 kΩ to 100 kΩ.', '1, OUT, 3', 'Put 1 and 3 across the supply and read OUT. Tap to turn the knob.', 'battery pot led'],
  motor: ['DC motor', 'Spins faster with more voltage.', 'M+ and M−', 'Connect to a battery. Swap the wires to reverse it.', 'battery switch motor'],
  node: ['Node', 'A junction point for wires.', 'One', 'Place it where several wires need to meet.', 'wire node wire'],
  npn: ['NPN transistor', 'A small current at B switches a larger one from C to E. Gain 100.', 'C, B, E', 'Drive B through a resistor (about 10 kΩ). Put the load on the C side and E to −.', 'resistor npn led', 'transistor-switch'],
  buzzer: ['Buzzer', 'Beeps above 3 V.', '+ and −', 'Wire it with a button or switch.', 'battery button buzzer', 'door-bell'],
  fuse: ['Fuse', 'Blows when current stays above its rating (0.5 to 10 A).', 'F and F', 'Wire in series next to the supply. Tap a blown fuse to replace it.', 'battery fuse dcbulb'],
  transformer: ['Transformer', 'Steps AC voltage up or down by the turns ratio. It does not pass DC.', 'P1, P2 (input), S1, S2 (output)', 'Set the turns, feed AC to P1/P2 and take the output from S1/S2.', 'inverter transformer acbulb'],
  inverter: ['Inverter', 'Turns DC (above 7 V) into 230 V AC.', '+, − (input), L, N (output)', 'Connect a 12 V battery, then the AC load to L and N. Never short L to N.', 'battery inverter socket', 'solar-inverter'],
  gate: ['Logic gate', 'AND, OR, NOT, NAND, NOR or XOR.', '+, −, inputs A and B, output Y', 'Power + and −. An input above half the supply reads as 1. Tap to change the gate.', 'switch gate led'],
  seg7: ['7-segment display', 'Shows digits using segments a to g.', 'a–g and C (common −)', 'Join C to −. Feed each segment about 2 V or more to light it.', 'battery switch seg7'],
  ne555: ['555 timer', 'Timer chip for delays and blinking.', 'GND, TRG, OUT, RST, THR, DIS, VCC', 'Power it with at least 4 V and tie RST to VCC. OUT goes high when TRG is under ⅓ supply, low when THR is over ⅔.', 'battery ne555 led'],
  keypad: ['Keypad', 'Grid of keys, up to 5 × 5.', 'Rows R1…, columns C1…', 'Join rows and columns to the Key chip. Tap the title on the keypad to rename keys.', 'keypad kbc arduino'],
  kbc: ['Key chip', 'Scans the keypad and sends key numbers to the Arduino.', 'R1–R5, C1–C5, +, −, D+, D−', 'Power it, wire the keypad, and join D+ and D− to digital pins. In code, readKey() returns the key number, or 0.', 'keypad kbc arduino'],
  mdisplay: ['Digit display', '2, 4 or 6 digit number display.', '+, −, DIO, CLK', 'Power it and join DIO and CLK to digital pins. Use showNumber(n) and clearDisplay().', 'arduino mdisplay'],
  arduino: ['Arduino board', 'Programmable controller.', 'VIN, 5V, GND, D2–D13, A0', 'Power VIN and GND with more than 6.5 V (9 or 12 V). Open Code and Upload. Tap the board to reset.', 'battery arduino resistor led', 'arduino-blink'],
  solar: ['Solar module', 'Makes DC from sunlight.', '+ and −', 'Connect to PV+/PV−. Tap to set sunlight to 100, 50 or 0%.', 'solar cc battery', 'solar-lamp'],
  cc: ['Charge controller', 'Charges a battery from the panel and runs a load.', 'PV±, BAT±, LD±', 'Panel to PV, battery to BAT, lamp to LD. The load cuts off when the battery falls below about 10.5 V.', 'solar cc dcbulb', 'solar-lamp'],
  cu: ['Consumer unit', 'Fuse box with a main switch and two circuits.', 'L IN, N IN, E IN, L1, L2, N, E', 'Bring the supply to the IN terminals and take circuits from L1 or L2 with N and E. Tap a lever to switch it.', 'inverter cu socket', 'consumer-unit'],
  jbox: ['Joint box', 'Joins cables neatly.', 'L1, L2 (linked), N, E', 'Bring live in on L1 and out on L2. Use N and E as shared points.', 'cu jbox socket'],
  socket: ['13A socket', 'Mains outlet with a demo lamp.', 'L, N, E', 'Wire L, N and E, then tap the socket to switch it on.', 'cu socket', 'consumer-unit'],
  wire: ['Wire', 'Connects two terminals.', 'None', 'Pick Wire, tap one terminal, then another.', 'battery wire dcbulb'],
  solderBtn: ['Soldering iron', 'Joins two terminals with solder.', 'None', 'Pick the iron, tap the first terminal, then the second.', 'iron wire node'],
  clearBtn: ['Clear board', 'Removes every part and wire.', 'None', 'Save your build first if you want to keep it.', 'clear'],
};
// Parts with their own pictures in images/howto and images/pins.
const HOW = new Set('battery switch resistor led button buzzer arduino switch2 motor sla dcbulb acbulb inter ldr diode zener cap pot node fuse transformer inverter gate seg7 keypad kbc mdisplay solar cc cu jbox socket wire solderBtn'.split(' '));
const PINS = new Set('battery sla led dcbulb acbulb switch switch2 inter button ldr resistor diode zener cap pot motor node npn buzzer fuse transformer inverter gate seg7 ne555 keypad kbc mdisplay arduino solar cc cu jbox socket'.split(' '));
// These pin photos carry no labels, so the labelled drawing stays underneath.
const UNLABELLED = new Set(['pot', 'npn', 'fuse', 'transformer']);
const art = (folder, id, alt) => `<img class="ds-art" src="images/${folder}/${id}.jpg" alt="${alt}">`;
const ICON = { sla: 'battery', solderBtn: 'iron', clearBtn: 'clear' };

let on = false, sheet = null;
const tray = $('tray'), head = tray.querySelector('.tray-head small'), title = tray.querySelector('.tray-head b');
const text = [title.textContent, head.textContent];
const close = () => { sheet?.remove(); sheet = null; };

function setMode(v) {
  on = v;
  tray.classList.toggle('datasheet', v);
  $('datasheetBtn').classList.toggle('on', v);
  $('datasheetBtn').setAttribute('aria-pressed', String(v));
  [title.textContent, head.textContent] = v ? ['Datasheets', 'Tap an item to read its manual.'] : text;
  if (!v) close();
}

const img = (icon, name = '') => `<img src="images/tray/${icon}.png" alt="${name}">`;

const chip = list => {
  const pins = list.split(' '), half = Math.ceil(pins.length / 2), h = half * 30 + 20;
  return `<svg class="ds-chip" viewBox="0 0 260 ${h}" role="img" aria-label="Pins: ${pins.join(', ')}"><rect x="80" y="4" width="100" height="${h - 8}" rx="8"/>` +
    pins.map((n, i) => { const l = i < half, y = 26 + (l ? i : i - half) * 30;
      return `<path d="M${l ? 62 : 180} ${y}h18"/><circle cx="${l ? 62 : 198}" cy="${y}" r="4"/><text x="${l ? 52 : 208}" y="${y + 4}" text-anchor="${l ? 'end' : 'start'}">${n}</text>`; }).join('') + '</svg>';
};
const spot = p => { const [t, x, z] = p.split(' '); return { t, x: +x, z: +z }; };
const ends = w => w.split('-').map(e => e.split('.'));
// Picture of the example, drawn from the same data that loads it onto the board
function diagram(ex) {
  const at = ex.parts.map(spot), pt = i => [at[i].x * 16 + 160, at[i].z * 16 + 90];
  return `<svg class="ds-circuit" viewBox="0 0 320 180" role="img" aria-label="Circuit picture">` +
    ex.wires.split(' ').map((w, k) => { const [[a], [b, r]] = ends(w), [x1, y1] = pt(a), [x2, y2] = pt(b);
      return `<path class="${r === 'minus' || r === 'gnd' ? 'neg' : ''}" d="M${x1} ${y1}V${(y1 + y2) / 2 + k % 5 * 4 - 8}H${x2}V${y2}"/>`; }).join('') +
    at.map((p, i) => `<image href="images/tray/${ICON[p.t] || p.t}.png" x="${pt(i)[0] - 21}" y="${pt(i)[1] - 21}" width="42" height="42"/>`).join('') + '</svg>';
}
const NAMES = { plus: '+', minus: '−', anode: '+', cathode: '−' };
const steps = ex => ex.wires.split(' ').map(w => '<li>' + ends(w).map(([i, r]) => `${M[spot(ex.parts[i]).t][0]}${ex.parts.length > 4 && spot(ex.parts[i]).t === 'resistor' ? ' R' + ex.parts.slice(0, +i + 1).filter(p => spot(p).t === 'resistor').length : ''} <b>${NAMES[r] || r.toUpperCase()}</b>`).join(' to ') + '</li>').join('');

function load(ex) {
  const parts = ex.parts.map(p => { const [k, v] = (p.split(' ')[3] || '').split('='); return { ...spot(p), ...(k && { [k]: +v }) }; });
  setMode(false); showBox(false);
  restore({ parts, wires: ex.wires.split(' ').map(w => ends(w).map(([i, r]) => [+i, r])), code: ex.code || $('code').value });
  if (ex.code) $('upload').click();
  setStatus('Example loaded. Tap switches and buttons to try it.', 'ok');
}

function open(id) {
  const [name, what, pins, use, chain, photo] = M[id], [specs, list, tip, mistake] = X[id], ex = EX[id];
  close();
  sheet = document.createElement('div');
  sheet.className = 'value-picker ds';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-label', name + ' datasheet');
  const card = (title, body) => `<section><h4>${title}</h4>${body}</section>`;
  sheet.innerHTML = `<div class="vp-card"><div class="vp-head">${img(ICON[id] || id)}<div><b>${name} datasheet</b><small>${what}</small></div><button type="button" class="vp-close" aria-label="Close">×</button></div>
    <div class="ds-tabs" role="tablist">${['Specs', 'How to use', 'Pins'].map((t, i) => `<button type="button" role="tab" data-tab="${i}">${t}</button>`).join('')}</div>
    <div class="vp-body">
    <div data-page="0"><dl>${specs.split(';').map(r => { const [k, v] = r.split(':'); return `<dt>${k}</dt><dd>${v}</dd>`; }).join('')}</dl>${photo ? `<img class="ds-photo" src="images/cards/${photo}.jpg" alt="Example build">` : ''}</div>
    <div data-page="1">${card('How to use', `<p>${use}</p>`)}
      ${ex ? card('Example circuit', (HOW.has(id) ? art('howto', id, name + ' example circuit') : diagram(ex)) + `<ol>${steps(ex)}</ol>`) : HOW.has(id) ? card('In a circuit', art('howto', id, name + ' in a circuit')) : card('Parts used together', `<div class="ds-chain">${chain.split(' ').map(i => img(i, i)).join('<span>→</span>')}</div>`)}
      ${card('Tip', `<p>✓ ${tip}</p>`)}<section class="ds-bad"><h4>⚠ Common mistake</h4><p>✕ ${mistake}</p></section></div>
    <div data-page="2">${PINS.has(id) ? art('pins', id, name + ' pins: ' + list) : ''}${!PINS.has(id) || UNLABELLED.has(id) ? chip(list) : ''}<p>${pins}</p></div></div>
    <div class="ds-foot">${ex ? '<button type="button" class="ds-try">▶ Try example circuit</button>' : ''}<button type="button" class="ds-close">Close</button></div></div>`;
  const tab = n => {
    sheet.querySelectorAll('[data-tab]').forEach(t => t.setAttribute('aria-selected', String(+t.dataset.tab === n)));
    sheet.querySelectorAll('[data-page]').forEach(p => { p.hidden = +p.dataset.page !== n; });
    sheet.querySelector('.vp-body').scrollTop = 0;
  };
  sheet.querySelectorAll('[data-tab]').forEach(t => { t.onclick = () => tab(+t.dataset.tab); });
  sheet.querySelectorAll('.vp-close, .ds-close').forEach(b => { b.onclick = close; });
  const go = sheet.querySelector('.ds-try');
  if (go) go.onclick = () => {
    // loading replaces the board, so ask once if there is work on it
    if (state.placed.length && !go.dataset.sure) { go.dataset.sure = 1; go.textContent = 'Tap again to replace your board'; return; }
    load(ex);
  };
  sheet.onclick = e => { if (e.target === sheet) close(); };
  tab(1);
  $('stage').appendChild(sheet);
}

$('datasheetBtn').addEventListener('click', () => {
  if (on) { setMode(false); return showBox(false); }
  clearSelection(); setStatus('Pick an item to read its manual.');
  setMode(true); showBox(true);
});
// Capture phase, so the normal "pick up this part" handlers never run while reading.
$('ui').addEventListener('click', e => {
  const b = e.target.closest('button'), id = b && (b.dataset.part || b.id);
  if (!on || !M[id]) return;          // category and Back buttons work as usual
  e.stopPropagation(); open(id);
}, true);
// The Parts button switches back to picking parts, keeping the tray open.
$('toggle').addEventListener('click', e => { if (on) { e.stopImmediatePropagation(); setMode(false); } }, true);
new MutationObserver(() => { if (on && !tray.classList.contains('open')) setMode(false); }).observe(tray, { attributes: true, attributeFilter: ['class'] });
addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
