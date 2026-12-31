// Run inside the project folder: node scripts/build-chat.mjs  (writes js/chatData.js for the in-app chat)
import fs from 'fs';
const grab=(f,n)=>{const s=fs.readFileSync(f,'utf8'),a=s.indexOf(n),b=s.indexOf('\n};',a);return eval('('+s.slice(s.indexOf('{',a),b+2)+')')};
const M=grab('js/datasheet.js','const M = {'),X=grab('js/datasheetExtra.js','export const X = {');
const alias={battery:'battery|cell|9v',sla:'12v battery|sla',led:'led',dcbulb:'dc bulb|bulb|lamp',acbulb:'ac bulb|mains bulb|230v bulb',switch:'switch|1 way switch|one way switch',switch2:'2 way switch|two way switch|staircase',inter:'intermediate switch|intermediate',button:'push button|button|doorbell switch',ldr:'ldr|light sensor|photoresistor',resistor:'resistor',diode:'diode',zener:'zener',cap:'capacitor|cap',pot:'potentiometer|pot|knob',motor:'motor',node:'node|junction',npn:'transistor|npn',buzzer:'buzzer|bell|door bell|doorbell',fuse:'fuse',transformer:'transformer',inverter:'inverter',gate:'logic gate|gate|nand|nor|xor',seg7:'7 segment|seven segment|segment display',ne555:'555|timer',keypad:'keypad',kbc:'key chip|keypad chip',mdisplay:'digit display|number display',arduino:'arduino',solar:'solar panel|solar module|solar',cc:'charge controller',cu:'consumer unit|fuse box',jbox:'joint box|junction box',socket:'socket|outlet|plug'};
// Full-sentence answers to "what is a …?"
const DEF={"battery": "A battery is a source of DC power that pushes current around a circuit.", "sla": "A 12V battery is a larger rechargeable battery used in solar and inverter projects.", "led": "An LED is a small light that lets current flow in one direction only.", "dcbulb": "A DC bulb is a lamp that lights up from a low-voltage DC supply.", "acbulb": "An AC bulb is a lamp that runs on 230V mains power.", "switch": "A switch is a component that opens or closes a circuit to turn something on or off.", "switch2": "A 2-way switch is a switch that sends current to one of two paths, as used for staircase lights.", "inter": "An intermediate switch is a switch that adds a third control point between two 2-way switches.", "button": "A push button is a switch that closes the circuit only while it is pressed.", "ldr": "A light sensor is a resistor whose resistance changes with the amount of light.", "resistor": "A resistor is a component that limits the flow of current.", "diode": "A diode is a component that lets current flow in one direction only.", "zener": "A Zener diode is a diode that holds a steady voltage.", "cap": "A capacitor is a component that stores electric charge and releases it when needed.", "pot": "A potentiometer is a resistor that you can adjust by turning a knob.", "motor": "A DC motor is a machine that turns electricity into spinning motion.", "node": "A node is a point where several wires join together.", "npn": "An NPN transistor is a component that uses a small current to switch a larger one.", "buzzer": "A buzzer is a component that makes a beeping sound when powered.", "fuse": "A fuse is a safety part that breaks the circuit when too much current flows.", "transformer": "A transformer is a device that steps AC voltage up or down.", "inverter": "An inverter is a device that changes DC power into 230V AC power.", "gate": "A logic gate is a component that gives an output based on the states of its inputs.", "seg7": "A 7-segment display is a display that shows digits using seven light bars.", "ne555": "A 555 timer is a chip used to create time delays and blinking signals.", "keypad": "A keypad is a set of buttons arranged in rows and columns.", "kbc": "A key chip is a chip that reads a keypad and tells the Arduino which key was pressed.", "mdisplay": "A digit display is a screen that shows numbers.", "arduino": "An Arduino board is a small programmable computer that controls circuits.", "solar": "A solar module is a panel that turns sunlight into DC power.", "cc": "A charge controller is a device that safely charges a battery from a solar panel.", "consumer": "", "cu": "A consumer unit is a fuse box that shares mains power into separate circuits.", "jbox": "A joint box is an enclosure where cables are safely joined.", "socket": "A 13A socket is an outlet where mains appliances are plugged in.", "wire": "A wire is a conductor that carries current between two terminals.", "solderBtn": "A soldering iron is a tool that joins two terminals with melted solder.", "clearBtn": "Clear board is a button that removes every part and wire."};
const parts=Object.entries(M).map(([id,m])=>{const x=X[id]||[];return{name:m[0],alias:(alias[id]||m[0]).split('|'),what:DEF[id]||m[1],use:m[3],pins:'Terminals: '+m[2]+'.',specs:(x[0]||'').split(';').join(', '),tip:x[2]||'',mistake:x[3]?'Common mistake: '+x[3]+'.':''}});
// App features. Each: title, keyword phrases, answer. CHECK THESE.
const app=[
['Save a build','save|saved|keep my work|keep my circuit','Tap Save in the top bar. The build is kept on this device and shows in My bench on Home.'],
['Delete a saved build','delete build|delete saved|delete project|remove saved','Delete it from its card in My bench. A cloud copy stays until you delete it from the cloud.'],
['Cloud backup','cloud|backup|upload build|private copy','Sign in, then upload a build from My bench. Private builds are only for you. The Free plan allows up to 50 cloud backups.'],
['Publish to community','publish|community|make public','Publish a build from My bench. Anyone can see and copy it, and your username is shown.'],
['Share with someone','share|friend|see my circuit|send my circuit','Upload the build to the cloud, then share it with a person by their username.'],
['Sign in','sign in|sign up|log in|login|account|register','Sign in with your email: tap the emailed link or type the code. Then choose a username. There is no Google login.'],
['Username','username|user name','A username is 3 to 20 lowercase letters, numbers or _. Others see it, never your email.'],
['Points and ranking','point|rank|score|leaderboard|level up|beginner|master','Build a working circuit and tap View project. You start at 10 points; Intermediate is 100 and Master is 300. Sign in with a username to be ranked.'],
['No points given','no points|not getting points|points not','Saved, shared and community builds earn no points. Clear the board, build it yourself, fix any safety problem, then tap View project.'],
['View project','view project|test my circuit|run circuit','Tap View project (the eye) to try your switches and buttons. Tap Back to building to edit.'],
['Place a part','add part|place|parts tray|add component','Open the Parts tray, tap a part, then tap an empty spot on the board.'],
['Wiring','add wire|connect two|join two|join part|join wire|solder|soldering','Choose Wire or the Soldering Iron in the tray, then tap two terminals.'],
['Clear the board','clear board|remove all|start again|start over|delete everything','Use Clear Board in the parts tray.'],
['Multimeter','multimeter|meter|current flowing|measure|voltage reading|probe','Open the Multimeter and set the dial: V⎓ for DC volts, V~ for AC volts, A for current, Ω for resistance, the sound symbol for continuity. Tap Probes, then a terminal for red and one for black.\n• Volts: put the probes across the part.\n• Current: break the circuit and put the meter in the gap.\n• Resistance: test with the power off.\nOL means over range.'],
['2D or 3D','2d|3d|slow|lag|laggy|webgl','Use the 2D / 3D button in the top bar. The app switches to 2D by itself if 3D is too slow or cannot start.'],
['Rotate screen','rotate screen|landscape|portrait','Use Rotate the screen in the top bar.'],
['Tutorial','tutorial|how to start|beginner guide|new here','Tap Help in the top bar to see the tutorial again.'],
['Whiteboard','whiteboard|draw|write note','Open Whiteboard from the top bar to draw and add text.'],
['Arduino code','code|sketch|upload code|program','Place an Arduino, power VIN and GND, open Code and tap Upload. analogWrite works on pins 3, 5, 6, 9, 10, 11; analogRead on A0.'],
['Datasheets','datasheet|manual','Tap Datasheets in the top bar, then tap a part to read its manual.'],
['Offline use','offline|without internet|no internet|data bundle','Building works offline. Sign-in, community and cloud need internet. Offline scores are sent when you reconnect.'],
['Price','free|pay|price|cost|plan','There is only a Free plan for now.'],
['Short circuit','short circuit','A short circuit means + reaches − with no load. Remove that wire and put a load in the loop.'],
['Nothing works','nothing happen|not working|nothing is powered|wont light','Check the loop runs from + back to −, the switches are closed and each part is the right way round.']];
const ABOUT={"Save a build": "Saving keeps a copy of your build on this device.", "Cloud backup": "Cloud backup is a copy of your build stored online under your account.", "Publish to community": "The community is where users post builds that everyone can view.", "Points and ranking": "Points are your score for building working circuits. They set your level: Beginner, Intermediate or Master.", "View project": "View project is a mode for trying out your finished circuit.", "Wiring": "A wire joins two terminals so current can flow between them.", "Multimeter": "A multimeter is a testing tool that measures voltage, current and resistance, and checks continuity.", "2D or 3D": "3D is the full view you can turn. 2D is a flat top view for slower devices.", "Whiteboard": "The whiteboard is a space for drawing and writing notes.", "Arduino code": "Arduino code is the program that tells the Arduino board what to do.", "Datasheets": "A datasheet is the manual for a part: what it does, its terminals and how to connect it.", "Short circuit": "A short circuit is a path from + to − with nothing to limit the current."};
app.forEach(x=>x[3]=ABOUT[x[0]]);
function engine(PARTS,APP){
 const clean=s=>' '+s.toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').replace(/(ch|sh|x)es\b/g,'$1').replace(/([a-z]{2,}[^s\s])s\b/g,'$1').trim()+' ';
 // one typo allowed in words of 5+ letters
 const near=(a,b)=>{if(a===b)return true;if(b.length<5||Math.abs(a.length-b.length)>1)return false;let i=0;while(a[i]===b[i])i++;return a.slice(i+1)===b.slice(i+1)||a.slice(i)===b.slice(i+1)||a.slice(i+1)===b.slice(i)||(a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2))};
 // score of a phrase found in the question: all its words must appear
 const score=(words,phrase)=>{const p=clean(phrase).trim().split(' ');return p.every(w=>words.some(x=>near(x,w)))?p.join('').length+p.length*3:0};
 const best=(words,list,keys)=>list.map(it=>[Math.max(...keys(it).map(k=>score(words,k))),it]).filter(x=>x[0]).sort((a,b)=>b[0]-a[0]);
 let last=null,lastI='what';   // what the chat is talking about
 function reply(q){
  const s=clean(q).replace(/^ (?:(?:and|so|also|ok|okay|but|then) )+(?=\S)/,' '),w=s.trim().split(' ');
  if(/^ (hi|hello|hey|good (morning|evening|afternoon)) /.test(s))return{text:'Hello! Ask me about a part or the app.'};
  if(/^ (thank|ok|okay|bye)/.test(s))return{text:'You are welcome.'};
  let p=best(w,PARTS,x=>x.alias)[0];
  // in "how do I wire it", wire is a verb, not the Wire part
  if(p&&p[1].name==='Wire'&&/ (wire|wiring) (it|them|this|that) /.test(s))p=undefined;
  const a=best(w,APP,x=>x[1].split('|'))[0];
  const what=/^ (what is|whats|what are|what does|explain|define|meaning|tell me about) /.test(s);
  if(a&&(!p||a[0]>p[0])){last={app:a[1]};return{text:(what&&a[1][3])||a[1][2]}}
  const asks=/ (mistake|wrong|why|burn|blow|terminal|pin|leg|side|positive|polarity|spec|rating|range|voltage|value|connect|wire|wiring|use|hook|setup|set up|join|work|do) /.test(s),it=/ (it|its|them|they|this|that|one|those) /.test(s);
  // follow-up: nothing named, but it points back to the last topic
  if(!p&&last&&(it||asks)){if(last.app)return{text:(/ what (is|does) /.test(s)&&last.app[3])||last.app[2]};}
  const follow=!p&&last&&last.part&&(it||asks);
  if(p||follow){const x=p?p[1]:last.part;
   let i=/ (mistake|wrong|not |wont|burn|blow|why|avoid|problem|broken)/.test(s)?'mistake':/ (terminal|pin|leg|side|positive|polarity)/.test(s)?'pins':/ (spec|rating|range|how many volt|what voltage|value)/.test(s)?'specs':/ (connect|wire|wiring|use|hook|setup|set up|join|how do i|how can i|how to|make|want|reverse)/.test(s)?'use':'what';
   // "and the diode?" keeps asking the same thing about a new part
   if(p&&/^ (and|what about|how about) /.test(clean(q)))i=lastI;
   last={part:x};lastI=i;
   const text={what:x.what,use:x.use,pins:x.pins,specs:x.specs||x.what,mistake:x.mistake+' '+x.use}[i];
   return{text:text.trim()}}
  if(!last&&/ (it|its|them) /.test(s))return{text:'Which part or feature do you mean?'};
  const guess=[...PARTS.flatMap(x=>x.alias.map(k=>[k,'What is a '+x.name+'?'])),...APP.flatMap(x=>x[1].split('|').map(k=>[k,x[0]]))]
   .filter(([k])=>clean(k).trim().split(' ').some(t=>t.length>3&&w.some(v=>near(v,t)))).map(g=>g[1]);
  if(guess.length)return{miss:true,text:'I am not sure. Did you mean one of these?',options:[...new Set(guess)].slice(0,3)};
  return{miss:true,text:'I do not know that yet. Try naming a part or a feature.'};
 }
 // "Did you mean" buttons for app topics send the title, so match titles exactly
 return{reply:q=>{const t=APP.find(x=>x[0]===q);if(t){last={app:t};return{text:t[2]}}return reply(q)}}
}
fs.writeFileSync('js/chatData.js','// Generated by scripts/build-chat.mjs. Do not edit by hand.\n'+
 `export const PARTS=${JSON.stringify(parts)};\nexport const APP=${JSON.stringify(app)};\nexport ${engine.toString()}\n`);
