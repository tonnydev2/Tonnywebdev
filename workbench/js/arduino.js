// Arduino sketch compiler, runtime and code editor.
import { allNodes, sim, state, termOf } from './state.js';

export const PWM = [3,5,6,9,10,11];

export function resetBoard(b) { b.modes = {}; b.out = {}; b.run = null; b.wake = 0; }

const TYPE = String.raw`(?:(?:static|const|volatile)\s+)*(?:(?:unsigned|signed)\s+)?(?:int|long|float|double|bool|boolean|byte|char|word|uint8_t|uint16_t|String)`;

// An array with no starting values: new int a[10][7] is filled with zeros
const zeros = ([n, ...rest]) => n === undefined ? 0 : Array.from({ length: n }, () => zeros(rest));

// Puts yield* in front of every call to the sketch's own functions, so delay() works inside them
function wrapCalls(js, names) {
  const calls = [...js.matchAll(new RegExp(`(?<!function\\* |\\.)\\b(?:${names.join('|')})\\s*\\(`, 'g'))];
  for (const m of calls.reverse()) {            // last first, so earlier positions stay right
    let end = m.index + m[0].length;
    for (let depth = 1; end < js.length && depth; end++) depth += js[end] === '(' ? 1 : js[end] === ')' ? -1 : 0;
    js = js.slice(0, m.index) + '(yield* ' + js.slice(m.index, end) + ')' + js.slice(end);
  }
  return js;
}

// Turns a small subset of Arduino C++ into a JavaScript generator
function compile(src) {
  let js = src.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '');
  // arrays: int a[3] = {1,2,3};  byte b[2][2] = {{1,0},{0,1}};  int c[5];
  js = js.replace(new RegExp(`\\b${TYPE}\\s+(\\w+)\\s*((?:\\[[^\\]]*\\]\\s*)+)(?:=\\s*(\\{[\\s\\S]*?\\})\\s*)?;`, 'g'), (m, name, dims, init) => {
    const sizes = [...dims.matchAll(/\[([^\]]*)\]/g)].map(d => d[1].trim() || '0');
    return `let ${name} = ${init ? init.replace(/\{/g, '[').replace(/\}/g, ']') : `zeros([${sizes}])`};`;
  });
  // functions, with or without parameters and return values
  const header = `\\b(?:void|${TYPE})\\s+(\\w+)\\s*\\(([^()]*)\\)\\s*`;
  js = js.replace(new RegExp(header + ';', 'g'), (m, name, args) => /^\s*$|\b(int|long|float|bool|byte|char|void)\b/.test(args) ? '' : m);
  const names = [];
  js = js.replace(new RegExp(header + '\\{', 'g'), (m, name, args) => {
    names.push(name);
    const params = args.split(',').map(p => p.replace(/\[.*?\]/g, '').trim().split(/[\s&*]+/).pop()).filter(p => p && p !== 'void');
    return `function* ${name}(${params}) {`;
  });
  if (!names.includes('setup') || !names.includes('loop')) throw Error('You need void setup() and void loop().');
  js = js.replace(new RegExp(`\\b${TYPE}\\s+(?=\\w)`, 'g'), 'let ')
    .replace(/\bdelay\s*\(/g, 'yield (');
  js = wrapCalls(js, names);
  const loops = (js.match(/\b(for|while|do)\b/g) || []).length;
  let braced = 0;
  js = js.replace(/\b((?:for|while)\s*\(.*\))\s*\{/g, (m, head) => { braced++; return head + ' { yield 0;'; });
  if (loops !== braced) throw Error('Put { } after every for and while. do-while is not supported.');
  const run = new Function('pinMode','digitalWrite','digitalRead','millis','HIGH','LOW','OUTPUT','INPUT','INPUT_PULLUP','analogWrite','analogRead','Serial','map','A0','readKey','showNumber','clearDisplay','zeros',
    js + '\nreturn function*(){ yield* setup(); while (true) { yield* loop(); yield 0; } };');
  return (...api) => run(...api, zeros);
}

function serial(text) {
  const out = document.getElementById('serial');
  out.textContent = (out.textContent + text).slice(-600);
  out.scrollTop = out.scrollHeight;
}

// Is there a path of wires from one terminal to another?
function linked(a, b) {
  const seen = new Set([a]);
  for (const n of seen) state.wires.forEach(w => { if (w.a === n) seen.add(w.b); if (w.b === n) seen.add(w.a); });
  return seen.has(b);
}
// Is this chip terminal wired to one of the board's digital pins?
const onPin = (board, chip, role) => [2,3,4,5,6,7,8,9,10,11,12,13].some(p => linked(termOf(chip, role), termOf(board, 'd' + p)));
const displays = b => state.placed.filter(d => d.type === 'mdisplay' && onPin(b,d,'dio') && onPin(b,d,'clk'));

function readKey(b) {
  const chip = state.placed.find(c => c.type === 'kbc' && c.queue.length && onPin(b,c,'dp') && onPin(b,c,'dm'));
  return chip ? chip.queue.shift() : 0;
}

export function runBoards() {
  const now = performance.now();
  state.placed.filter(b => b.type === 'arduino').forEach(b => {
    const v = role => sim.volts[allNodes.indexOf(termOf(b, role))] || 0;
    b.on = v('vin') - v('gnd') > 6.5;
    b.setLeds?.(b.on, b.on && b.out?.[13] > 0);
    if (!b.on) return resetBoard(b);
    if (!sim.sketch) return;
    const pin = p => { if (!(p >= 2 && p <= 13)) throw Error('Use pins 2 to 13.'); return p; };
    let solves = 0;                        // circuit re-solves this frame
    const read = role => { if (b.dirty) { solves++; sim.resolve(); b.dirty = false; } return v(role) - v('gnd'); };
    const write = (map, p, x) => { if (map[p] !== x) { map[p] = x; b.dirty = true; } };
    try {
      b.run ||= sim.sketch(
        (p, m) => write(b.modes, pin(p), m),
        (p, x) => write(b.out, pin(p), x),
        p => read('d' + pin(p)) > 2.5 ? 1 : 0,
        () => Math.round(performance.now()), 1, 0, 'OUTPUT', 'INPUT', 'INPUT_PULLUP',
        (p, x) => { if (!PWM.includes(p)) throw Error('analogWrite needs a ~ pin: 3, 5, 6, 9, 10 or 11.'); write(b.out, p, Math.max(0, Math.min(255, x)) / 255); },
        p => { if (p !== 14) throw Error('analogRead works on A0.'); return Math.max(0, Math.min(1023, Math.round(read('a0') / 5 * 1023))); },
        { begin() {}, print: x => serial(String(x)), println: (x = '') => serial(x + '\n') },
        (x, a, b2, c, d) => Math.trunc((x-a) * (d-c) / (b2-a) + c), 14,
        () => readKey(b),
        n => displays(b).forEach(d => { const s = String(n); d.value = s.length > d.digits ? '-'.repeat(d.digits) : s; }),
        () => displays(b).forEach(d => d.value = ''))();
      for (let i = 0; i < 50 && solves < 40 && now >= b.wake; i++   /* pause a busy loop so the phone stays responsive */) {
        const wait = b.run.next().value;
        if (wait > 0) b.wake = now + wait;
      }
    } catch (e) { sim.sketch = null; document.getElementById('msg').textContent = e.message; }
  });
}

document.getElementById('codeBtn').onclick = () => document.getElementById('editor').classList.toggle('hidden');
document.getElementById('upload').onclick = () => {
  const msg = document.getElementById('msg');
  state.placed.filter(b => b.type === 'arduino').forEach(resetBoard);
  document.getElementById('serial').textContent = '';
  try {
    sim.sketch = compile(document.getElementById('code').value);
    sim.sketch(...Array(17))();   // check it builds
    msg.textContent = 'Uploaded. Power VIN and GND to run.';
  } catch (e) { sim.sketch = null; msg.textContent = 'Error: ' + e.message; }
};
