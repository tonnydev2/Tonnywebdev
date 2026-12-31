// Specs, tips, mistakes, pin names and loadable example circuits for the datasheets.
// id: [specs "Name:value;…", pins "A B …", tip, common mistake]
export const X = {
battery:['Voltage:1.5–12 V;Type:DC','+ −','Choose the lowest voltage that does the job.','Joining + straight to −'],
sla:['Voltage:12 V;Capacity:7 Ah','+ −','Use it behind a charge controller.','Shorting the posts'],
led:['Drop:about 2 V;Direction:one way','+ −','220 Ω suits 5–9 V.','No series resistor'],
dcbulb:['Rated:9 V;Polarity:none','A B','Parallel bulbs keep full brightness.','Using 230 V'],
acbulb:['Rated:230 V AC','L N','Put the switch on the live side.','Feeding it from a battery'],
switch:['Poles:1;Ways:1','A B','Switch the positive or live wire.','Wiring it across the supply'],
switch2:['Poles:1;Ways:2','COM L1 L2','Keep L1 to L1 and L2 to L2.','Supply on L1 instead of COM'],
inter:['Terminals:4','A B C D','It goes between two 2-way switches.','Using it as a 1-way switch'],
button:['Type:momentary','A B','Good for door bells and 555 triggers.','Expecting it to stay on'],
ldr:['Light:500 Ω;Dark:100 kΩ','A B','Pair it with a transistor.','No resistor with the LED'],
resistor:['Range:10 Ω–100 kΩ','A B','Higher value means less current.','Too low a value for an LED'],
diode:['Drop:about 0.7 V','A K','The band marks K.','Fitting it backwards'],
zener:['Voltage:3.3–15 V','A K','Always add a series resistor.','No current-limiting resistor'],
cap:['Range:10 µF–10 mF','+ −','Bigger values charge more slowly.','Reversed polarity'],
pot:['Range:1–100 kΩ;Steps:25%','1 OUT 3','Use OUT as a voltage divider.','Shorting OUT to the supply'],
motor:['Winding:20 Ω;Type:DC','M+ M−','Speed follows voltage.','Using an AC supply'],
node:['Terminals:1','•','Use nodes to keep wiring tidy.','Joining + and − at one node'],
npn:['Gain:100;Base drop:0.7 V','C B E','About 10 kΩ on the base works well.','No base resistor'],
buzzer:['Starts above:3 V','+ −','A push button makes a door bell.','Supply under 3 V'],
fuse:['Rating:0.5–10 A','F F','Pick a rating just above normal current.','Wiring it in parallel'],
transformer:['Input:AC only','P1 P2 S1 S2','Turns ratio sets the output.','Feeding it DC'],
inverter:['Input:above 7 V DC;Output:230 V AC','+ − L N','Use the 12 V battery.','Shorting L to N'],
gate:['Supply:above 3 V;Types:6','+ − A B Y','Tap to change the gate type.','Leaving the gate unpowered'],
seg7:['Segment on:about 2 V;Common:cathode','a b c d e f g C','b and c alone show a 1.','C not joined to −'],
ne555:['Supply:4 V or more;Pins here:7','GND TRG OUT RST THR DIS VCC','Astable: f = 1.44 / ((R1 + 2×R2) × C). One pulse: T = 1.1 × R × C.','RST left unconnected'],
keypad:['Size:up to 5 × 5','R C','Rename keys to suit your project.','Rows and columns swapped'],
kbc:['Supply:above 3 V;Matrix:5 × 5','R1-5 C1-5 + − D+ D−','readKey() returns 0 when nothing is new.','D+ or D− left unwired'],
mdisplay:['Digits:2, 4 or 6','+ − DIO CLK','Too many characters show dashes.','DIO or CLK not on a pin'],
arduino:['VIN:above 6.5 V;Pins:D2–D13, A0;PWM:3 5 6 9 10 11','VIN 5V GND D2-D13 A0','Use delay() to time blinks.','Powering nothing on VIN'],
solar:['Output:about 21 V open;Sun:100, 50, 0%','+ −','Charge through the controller.','Wiring it straight to a lamp'],
cc:['Load off:below 10.5 V;Load on:above 11.5 V','PV+ PV− BAT+ BAT− LD+ LD−','Connect the battery first on real hardware.','Panel on the BAT terminals'],
cu:['Circuits:2;Main switch:1','LIN NIN EIN L1 L2 N E','Switch off before changing wiring.','Live and neutral swapped'],
jbox:['Terminals:L1 L2 N E','L1 L2 N E','L1 and L2 are joined inside.','Putting N on L2'],
socket:['Supply:230 V AC','L N E','Always wire the earth.','Missing earth'],
wire:['Resistance:almost zero','• •','Red for +, black for − keeps it readable.','Creating a short circuit'],
solderBtn:['Use:joins two terminals','• •','Zoom in on crowded boards.','Picking the same terminal twice'],
clearBtn:['Removes:everything','•','Save first.','Clearing an unsaved build'],
};

// Example circuits. parts: "type x z value"; wires: "partIndex.role-partIndex.role"
const bench = (parts, wires, code) => ({ parts, wires, code });
const lamp = bench(['battery -5 0','switch -1 -3','resistor 3 -3','led 5 1'], '0.plus-1.a 1.b-2.a 2.b-3.anode 3.cathode-0.minus');
const bell = bench(['battery -4 0','button 0 -3','buzzer 4 0'], '0.plus-1.a 1.b-2.a 2.b-0.minus');
const timer = bench(['battery -8 0','ne555 0 0','resistor -3 -4 ohm=10000','resistor 3 -4 ohm=10000','cap 0 4 uf=100','resistor 5 0','led 8 2'],
  '0.plus-1.vcc 0.plus-1.rst 0.plus-2.a 2.b-1.dis 2.b-3.a 3.b-1.thr 1.thr-1.trig 1.thr-4.anode 4.cathode-0.minus 1.gnd-0.minus 1.out-5.a 5.b-6.anode 6.cathode-0.minus');
const blink = bench(['battery -8 0','arduino 0 0','resistor 6 -3','led 8 1'], '0.plus-1.vin 0.minus-1.gnd 1.d13-2.a 2.b-3.anode 3.cathode-1.gnd',
  'void setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(500);\n  digitalWrite(13, LOW);\n  delay(500);\n}');
const stairs = bench(['battery -7 2','switch2 -3 -2','switch2 3 -2','dcbulb 6 2'], '0.plus-1.com 1.l1-2.l1 1.l2-2.l2 2.com-3.a 3.b-0.minus');
const spin = bench(['battery -4 0','switch 0 -3','motor 4 0'], '0.plus-1.a 1.b-2.a 2.b-0.minus');
export const EX = { battery:lamp, switch:lamp, resistor:lamp, led:lamp, button:bell, buzzer:bell, ne555:timer, arduino:blink, switch2:stairs, motor:spin };
