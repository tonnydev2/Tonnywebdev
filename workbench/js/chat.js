// Offline Workbench Helper. One conversation, shown as a dialog box (top bar) or full screen (Home).
import { PARTS, APP, engine } from './chatData.js';

import { diagnose, NAME } from './doctor.js';
import { diagram, notes, text } from './sketch.js';
import { isBuildRequest, normalise, parseAdd, plan } from './builder.js';
import { applyFix, planAdd, read, boardHasParts, build, canUndo, inspect, showBoard, undo } from './actions.js';
import { checkCircuit } from './circuit.js';
import { links } from './parts/extras.js';
import { remember, recall, sync } from './learn.js';
import { view } from './view.js';
import { state, sim, allNodes } from './state.js';

const FIX = /\b(fix|repair|correct|solve|sort out)\b.*\b(circuit|wiring|board|fault|it|this|mine|my|build)\b|^\s*(fix|repair)\s*$/i;
const NOT_A_BUILD = /\b(know|help|learn|understand|about|save|saved|delete|share|publish|datasheet|information)\b|\bmake (it|my|the)\b/i;
const DOCTOR = /(check|test|debug|diagnose|wrong with).*(circuit|build|wiring|board)|(why|not|isn.?t|doesn.?t|won.?t).*(work|light|lit|glow|spin|turn|sound|power|on\b)/i;

const { reply } = engine(PARTS, APP);
const box = document.createElement('section');
box.id = 'chat'; box.hidden = true;
box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Workbench Helper');
box.innerHTML = `<header><span>Workbench Helper</span><button type="button" data-a="check">Check circuit</button><button type="button" data-a="missed">Unanswered</button><button type="button" data-a="close" aria-label="Close chat">✕</button></header>
<div class="log" aria-live="polite"></div>
<form><input autocomplete="off" placeholder="Ask, or say what to build" aria-label="Question"><button>Send</button></form>`;
const holder = document.createElement('div');   // turns with the wiring board
holder.id = 'chatStage'; holder.append(box); document.body.appendChild(holder);
const log = box.querySelector('.log'), input = box.querySelector('input');

let missed = [];
try { missed = JSON.parse(localStorage.getItem('wbh-missed')) || []; } catch {}

let finish = null;   // completes the reply that is still typing
function typeOut(d, text, done) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { d.textContent = text; return done(); }
  let i = 0;
  const end = () => { clearInterval(timer); d.textContent = text; finish = null; done(); };
  const timer = setInterval(() => {
    const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
    i += 2; d.textContent = text.slice(0, i);
    if (stick) log.scrollTop = log.scrollHeight;
    if (i >= text.length) end();
  }, 24);
  finish = end; d.onclick = () => finish === end && end();
}
function show(text, me, options) {
  finish?.();
  const d = document.createElement('div');
  d.className = 'm' + (me ? ' me' : ''); log.append(d);
  const done = () => {
    if (!options) return;
    const c = document.createElement('div'); c.className = 'chips';
    options.forEach(o => { const b = document.createElement('button'); b.type = 'button'; b.textContent = o; b.onclick = () => ask(o); c.append(b); });
    d.after(c); log.scrollTop = log.scrollHeight;
  };
  if (me) d.textContent = text; else typeOut(d, text, done);
  log.scrollTop = log.scrollHeight;
}
function look() {
  checkCircuit();   // fresh readings before looking
  return diagnose({ placed: state.placed, wires: state.wires, nodes: allNodes, volts: sim.volts }, links);
}
function check() {
  const text = look();
  show(text, false, boardHasParts() && !text.startsWith('I found no fault') ? ['Fix it for me'] : undefined);
}

// ---------- the whiteboard ----------
const DRAW = /\b(diagram|schematic)\b/i;
const NOTES = /\b(make|write|take|add|give|put|create)\b.*\bnotes?\b|^\s*notes?\b|\bnote (this|it) down\b/i;
function whiteboard(q) {
  // "draw a staircase light diagram" works without touching the board
  const named = /\b(a|an)\b/i.test(q) ? plan(q).plan : null;
  if (!named && !boardHasParts()) return show('Build something first, or name it, for example "draw a diagram of a staircase light".', false, ['Draw a diagram of a staircase light']);
  const circuit = named || read(), title = named?.name, items = [];
  if (DRAW.test(q)) items.push(...diagram(circuit, title));
  if (NOTES.test(q)) {
    const below = items.length ? Math.max(...items.map(t => t.t === 'Text' ? t.y + t.h : Math.max(...t.p.filter((v, i) => i % 2)))) + 20 : 0;
    items.push(text(10, below, notes(circuit, title && title + ' notes'), 13));
  }
  watch();
  window.wbHelper.add(items);
  show('I added it to your whiteboard. Tap Save to keep it with your build.', false, ['Remove from whiteboard']);
}

// ---------- changing the board ----------
function addParts(items, target) {
  const change = planAdd(items, target);
  if (change.cannot) return show(`${change.cannot} I have not changed your board.`, false);
  let done;
  try { done = applyFix(change); } catch (e) { console.error(e); return show('Something went wrong. Tap Undo to get your board back.', false, ['Undo']); }
  watch();
  show(`I added it to your circuit:\n• ${done.join('\n• ')}`, false, ['Check my circuit', 'Undo']);
}
let pending = null;   // a build waiting for permission to replace the board
function runBuild(p) {
  try { build(p); } catch (e) { console.error(e); return show('Something went wrong while building. Tap Undo to get your board back.', false, ['Undo']); }
  const count = p.parts.reduce((t, x) => t.set(x.type, (t.get(x.type) || 0) + 1), new Map());
  const list = [...count].map(([t, n]) => (n > 1 ? n + ' × ' : '') + (NAME[t] || t)).join(', ');
  watch();
  show(`Built: ${p.name}.\nParts: ${list}.\n${p.note}`.trim(), false, ['Undo']);
}
// get the chat out of the way so the wiring can be seen
function watch() { closeChat(); showBoard(); }
function startBuild(result) {
  if (result.unsupported) return show(`I can't build "${result.unsupported}" circuits yet, so I have not changed your board.`, false, ['Build a staircase light', 'Build a 555 blinker', 'Build an AND gate']);
  if (!boardHasParts()) return runBuild(result.plan);
  pending = result.plan;
  show(`Building "${result.plan.name}" will replace what is on your board. Go ahead?`, false, ['Yes, replace my board', 'Cancel']);
}
function fixBoard() {
  if (!boardHasParts()) return show('The board is empty. Tell me what to build instead.', false, ['Build a staircase light']);
  const report = look(), fix = inspect();
  const multiway = fix.parts.some(p => p.type === 'switch2' || p.type === 'inter');
  // never rewire a different design that already works
  if (report.startsWith('I found no fault') && !multiway) return show(report, false);
  if (fix.cannot) return show(`I can't safely rewire this mix of parts, so I have not changed anything.\n${report}`, false);
  let done;
  try { done = applyFix(fix); } catch (e) { console.error(e); return show('Something went wrong while fixing. Tap Undo to get your board back.', false, ['Undo']); }
  if (!done.length) return show(`The wiring is already right, so I changed nothing.\n${report}`, false);
  const shown = done.length > 10 ? [...done.slice(0, 10), `…and ${done.length - 10} more`] : done;
  watch();
  show(`I changed your board:\n• ${shown.join('\n• ')}`, false, ['Check my circuit', 'Undo']);
}
let teaching = null;   // a question waiting for the person to supply the answer

// change the board by rebuilding it from its description, so Undo works
function edit(q) {
  const m = /^\s*(?:please )?(remove|delete|take out|replace|swap|change)\s+(.+?)(?:\s+(?:with|for|to)\s+(.+))?\s*$/i.exec(q);
  if (!m || !boardHasParts() || /whiteboard|diagram|note|save/i.test(q)) return false;
  const [, verb, what, into] = m, swap = /replace|swap|change/i.test(verb);
  const kind = t => {
    const said = t.toLowerCase().replace(/^(the|a|an|my) /, '').trim();
    return Object.keys(NAME).find(k => said === k || said === NAME[k].toLowerCase())
      || ['zener', 'diode', 'fuse', 'ldr', 'cap'].find(k => said.startsWith(k)) || parseAdd('add ' + said).items[0];
  };
  const old = kind(what), circuit = read(), i = circuit.parts.findIndex(p => p.type === old);
  if (!old || (swap && !into)) return false;
  if (i < 0) { show(`There is no ${NAME[old] || old} on your board.`, false); return true; }
  if (!swap) {
    circuit.parts.splice(i, 1);
    circuit.wires = circuit.wires.filter(w => w.every(e => e[0] !== i)).map(w => w.map(([k, r]) => [k > i ? k - 1 : k, r]));
  } else {
    const ohm = /^([\d.]+)\s*(k)?\s*(?:ohms?|Ω)?$/i.exec(into.trim());
    const type = ohm && old === 'resistor' ? old : kind(into);
    if (!type) return false;
    const two = t => ['led', 'diode', 'zener', 'cap'].includes(t) ? ['anode', 'cathode'] : ['switch', 'button', 'fuse', 'resistor', 'ldr', 'dcbulb', 'acbulb', 'motor', 'buzzer'].includes(t) ? ['a', 'b'] : null;
    const from = two(old), to = two(type);
    if (type !== old && !(from && to)) { show('I can only swap two-pin parts for now. Your board is unchanged.', false); return true; }
    circuit.parts[i] = ohm ? { type, ohm: +ohm[1] * (ohm[2] ? 1000 : 1) } : { type };
    if (type !== old) circuit.wires = circuit.wires.map(w => w.map(([k, r]) => [k, k === i ? to[from.indexOf(r)] : r]));
  }
  runBuild({ ...circuit, name: swap ? 'your circuit with the part replaced' : 'your circuit without that part', note: '' });
  return true;
}

// a working circuit that is viewed gets remembered
document.getElementById('viewBtn').addEventListener('click', () => setTimeout(() => {
  if (!view.active || sim.fromSave || !state.placed.some(c => c.lit || c.sounding)) return;
  const circuit = read(), title = circuit.parts.map(p => NAME[p.type] || p.type).sort().join(', ');
  remember('circuit', title, '', circuit);
}, 1500));

function ask(q) {
  show(q, true);
  const asked = teaching; teaching = null;
  if (asked && !/\?\s*$/.test(q)) {
    if (/^\s*(skip|no|cancel)\b/i.test(q)) return show('Okay.', false);
    remember('qa', asked, q);
    return show('Thanks, I will remember that. Other users see it once it is approved.', false);
  }
  const waiting = pending; pending = null;
  if (waiting && /^\s*(yes|y|ok|go ahead)\b/i.test(q)) return runBuild(waiting);
  if (waiting && /^\s*(no|cancel)\b/i.test(q)) return show('Okay, your board is unchanged.', false);
  if (/^\s*(please )?undo\b/.test(normalise(q))) return show(canUndo() && undo() ? 'Undone. Your board is as it was before.' : 'There is nothing to undo.', false);
  if (q === 'Remove from whiteboard') { window.wbHelper.remove(); return show('Removed from the whiteboard.', false); }
  if (!/^\s*how\b/i.test(q) && !/\b(delete|remove|save)\b/i.test(q) && (DRAW.test(q) || NOTES.test(q))) return whiteboard(q);
  const said = normalise(q), howTo = /^\s*(how|what|why|where|when)\b/i.test(q);
  const learn = /^\s*(?:learn|remember) (?:this|my circuit) as (.+)$/i.exec(q);
  if (learn && boardHasParts()) { remember('circuit', learn[1], '', read()); return show(`Learned "${learn[1]}". Say "build ${learn[1]}" any time.`, false); }
  const known = /^\s*(?:build|make)\s+(?:a |an |my |the )?(.+)$/i.exec(q), found = known && recall('circuit', known[1]);
  if (found) return startBuild({ plan: { ...found.circuit, name: found.title, note: 'I learned this one from a user.' } });
  if (!howTo && edit(q)) return;
  if (!howTo && (FIX.test(said) || q === 'Fix it for me' || /\bmake (it|this|my circuit) work\b/i.test(q))) return fixBoard();
  if (DOCTOR.test(said)) return check();
  // "add a switch", or "hook up a buzzer to this"
  if (!howTo && !NOT_A_BUILD.test(said) && (/\badd\b/.test(said) || /\bbuild\b.*\bto (it|this|thos|that|my circuit|the circuit|the project)\b/.test(said))) {
    const { items, target } = parseAdd(q);
    if (items.length && boardHasParts()) return addParts(items, target);
    if (items.length) { const result = plan('build ' + said.replace(/\badd\b/, '')); if (!result.unclear) return startBuild(result); }
  }
  if (isBuildRequest(said) && !NOT_A_BUILD.test(said)) {
    const result = plan(said);
    if (!result.unclear) return startBuild(result);
  }
  const r = reply(q);
  if (r.miss) { missed.push(q); try { localStorage.setItem('wbh-missed', JSON.stringify(missed.slice(-200))); } catch {} }
  if (r.miss) {
    const m = recall('qa', q);
    if (m) return show(`${m.answer}\n(Taught by a user)`, false);
    teaching = q;
    return show("I don't know that yet. If you do, type the answer and I will remember it, or say skip. Please leave out personal details.", false, ['skip']);
  }
  show(r.text, false, r.options);
}

// The phone's own keyboard cannot follow a rotated screen, so landscape gets a built-in one.
const keys = document.createElement('div'); keys.className = 'keys';
['1234567890', 'qwertyuiop', 'asdfghjkl', 'zxcvbnm?⌫', ' '].forEach(row => {
  const line = document.createElement('div');
  [...row].forEach(ch => {
    const b = document.createElement('button'); b.type = 'button';
    b.textContent = ch === ' ' ? 'space' : ch; if (ch === ' ') b.className = 'space';
    b.onclick = () => { input.value = ch === '⌫' ? input.value.slice(0, -1) : input.value + ch; input.scrollLeft = input.scrollWidth; };
    line.append(b);
  });
  keys.append(line);
});
box.append(keys); keys.hidden = true;
function orient() {
  const turned = document.body.classList.contains('rotated');
  input.readOnly = turned; input.inputMode = turned ? 'none' : 'text';
  if (turned) input.blur(); else keys.hidden = true;
}
new MutationObserver(orient).observe(document.body, { attributes: true, attributeFilter: ['class'] });
input.addEventListener('click', () => { if (input.readOnly) keys.hidden = false; });
log.addEventListener('pointerdown', () => { keys.hidden = true; });
orient();

export function openChat(full = false) {
  sync();
  box.classList.toggle('full', full);
  box.hidden = false;
  log.scrollTop = log.scrollHeight;
}
// returns true if a chat was open
export function closeChat() {
  const was = !box.hidden;
  box.hidden = true;
  return was;
}

box.querySelector('form').onsubmit = e => { e.preventDefault(); const q = input.value.trim(); if (q) { input.value = ''; ask(q); } };
box.querySelector('[data-a="check"]').onclick = () => { show('Check my circuit', true); check(); };
box.querySelector('[data-a="close"]').onclick = closeChat;
box.querySelector('[data-a="missed"]').onclick = () => show(missed.length ? missed.join('\n') : 'No unanswered questions yet.');
// keep typing from triggering bench keyboard shortcuts
box.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') closeChat(); });

const askBtn = document.getElementById('askBtn');
if (askBtn) askBtn.onclick = () => (box.hidden ? openChat(false) : closeChat());

show('Ask me about a part, tell me what to build, or let me fix your circuit.', false, ['Build a staircase light', 'Draw the diagram', 'Make notes', 'Fix my circuit', 'Check my circuit', 'What is a resistor?', 'How do I save my build?', 'How do I get points?']);
