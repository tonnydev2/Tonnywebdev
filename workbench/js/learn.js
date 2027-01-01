// Helper memory: taught answers and circuits. Kept on the device; signed-in users also share them
// through Supabase, where others see an entry only after it is approved.
import { cloudClient, cloudUser, initCloud } from './cloud.js';
import { NAME } from './doctor.js';

const KEY = 'wbh-memory';
let memory = [];
try { memory = JSON.parse(localStorage.getItem(KEY)) || []; } catch {}

const STOP = new Set('a an the is are do does i my to of in on and or it how what why can you me'.split(' '));
const words = s => new Set(String(s).toLowerCase().match(/[a-z0-9]+/g)?.filter(w => !STOP.has(w)) || []);
const score = (a, b) => { const x = words(a), y = words(b), both = [...x].filter(w => y.has(w)).length; return both / (x.size + y.size - both || 1); };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(memory.slice(-500))); } catch {} };

// shared entries come from other people, so check their shape before using them
const safe = c => c && Array.isArray(c.parts) && c.parts.length > 0 && c.parts.length <= 40 && c.parts.every(p => Object.hasOwn(NAME, p.type))
  && Array.isArray(c.wires) && c.wires.every(w => w.length === 2 && w.every(([i, r]) => c.parts[i] && typeof r === 'string'));

export async function remember(kind, title, answer, circuit) {
  const entry = { kind, title: title.slice(0, 200), answer: (answer || '').slice(0, 1000), circuit: circuit || null };
  memory = memory.filter(m => !(m.kind === kind && m.title === entry.title)).concat(entry);
  save();
  try {
    await initCloud();
    if (cloudUser()) await cloudClient().from('helper_memory').insert(entry);
  } catch (e) { console.warn('Could not share with the helper memory', e); }
}

export async function sync() {
  try {
    await initCloud();
    const { data } = await cloudClient().from('helper_memory').select('kind,title,answer,circuit').eq('approved', true).limit(500);
    for (const m of data || []) if (!memory.some(x => x.kind === m.kind && x.title === m.title)) memory.push(m);
    save();
  } catch {}   // offline or not set up yet: the device memory still works
}

export function recall(kind, q) {
  let best = null, top = 0.59;
  for (const m of memory) if (m.kind === kind && (kind === 'qa' || safe(m.circuit))) { const s = score(q, m.title); if (s > top) { top = s; best = m; } }
  return best;
}
