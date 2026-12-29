// Draws the public contribution calendar with the knight from The Templar Journey running on top of it.
// Usage: node scripts/graph.mjs [login]
import { readFileSync, writeFileSync } from 'node:fs';

const login = process.argv[2] ?? 'Rafhael1';
const response = await fetch(`https://github.com/users/${login}/contributions`);
if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
const html = await response.text();
const days = [...html.matchAll(/<td[^>]*data-date[^>]*>/g)]
  .map(([tag]) => ({ date: tag.match(/data-date="([\d-]+)"/)[1], level: Number(tag.match(/data-level="(\d)"/)[1]) }))
  .sort((a, b) => a.date.localeCompare(b.date));
const total = html.match(/([\d,]+)\s+contributions?\s+in the last year/)?.[1];
if (days.length < 360 || !total) throw new Error('The contribution calendar changed format');

// Layout
const PITCH = 22, CELL = 18, LEFT = 2, TOP = 118, SCALE = 1.5;
const first = new Date(days[0].date + 'T00:00:00Z');
const cells = days.map(day => {
  const date = new Date(day.date + 'T00:00:00Z');
  return { ...day, date, week: Math.floor(((date - first) / 864e5 + first.getUTCDay()) / 7), row: date.getUTCDay() };
});
const weeks = cells.at(-1).week + 1;
const WIDTH = LEFT * 2 + weeks * PITCH - (PITCH - CELL), GROUND = TOP + 7 * PITCH, HEIGHT = GROUND + 30;

// The first active day of each week is where the knight can stand.
const tops = Array(weeks).fill(GROUND);
for (const { week, row, level } of cells) if (level) tops[week] = Math.min(tops[week], TOP + row * PITCH);

// Run, jump and land, sampled at 120 steps per second
const DT = 1 / 120, GRAVITY = 1900, SPEED = 230, FOOT = 10;
const surface = x => {
  const from = Math.max(0, Math.floor((x - FOOT - LEFT) / PITCH)), to = Math.min(weeks - 1, Math.floor((x + FOOT - LEFT) / PITCH));
  return Math.min(...tops.slice(from, to + 1));
};
const START = LEFT + 32, END = WIDTH - LEFT - 32;
const me = { x: START, y: surface(START), vy: 0, air: false, dir: 1, landed: 1 };
const samples = [];
let time = 0;
const record = (row, cell) => samples.push({ time, x: me.x, y: me.y, dir: me.dir, row, cell });
const clamp = value => Math.max(0, Math.min(7, value));
function rest(seconds) {
  const start = time;
  while (time < start + seconds) {
    if (me.landed < .3) record(3, clamp(Math.floor(me.landed / .3 * 8)));
    else record(0, Math.floor((time - start) * 6) % 8);
    time += DT; me.landed += DT;
  }
}
function run(target) {
  me.dir = Math.sign(target - me.x);
  const start = time;
  while ((target - me.x) * me.dir > 0 || me.air) {
    if ((target - me.x) * me.dir > 0) me.x += me.dir * SPEED * DT;
    if (!me.air) {
      const rise = me.y - surface(me.x + me.dir * 34);
      if (rise > 2) { me.air = true; me.vy = -Math.sqrt(2 * GRAVITY * (rise + 24)); }
      else if (surface(me.x) > me.y) { me.air = true; me.vy = 0; }
    } else {
      const before = me.y;
      me.vy += GRAVITY * DT; me.y += me.vy * DT;
      const floor = surface(me.x);
      if (me.vy > 0 && before <= floor + 1 && me.y >= floor) Object.assign(me, { y: floor, vy: 0, air: false, landed: 0 });
      // A taller column came up mid-fall: jump again
      else if (me.vy > 0 && me.y > floor) me.vy = -Math.sqrt(2 * GRAVITY * (me.y - floor + 24));
    }
    time += DT;
    if (time > 90) throw new Error(`The knight got stuck at x=${me.x}`);
    if (me.air) record(2, clamp(Math.round((me.vy / 600 + 1) * 3.5)));
    else record(1, Math.floor((time - start) * 13) % 8);
  }
}
rest(1.5); run(END); rest(5); run(START); rest(.5);

const length = time, percent = value => +(value / length * 100).toFixed(2), px = value => +value.toFixed(1);
const changes = (key, css) => samples.filter((s, i) => !i || key(s) !== key(samples[i - 1])).map(s => `${percent(s.time)}%{transform:${css(s)}}`).join('');
const path = samples.filter((s, i) => {
  const before = samples[i - 1], after = samples[i + 1];
  if (!before || !after) return true;
  const moved = s.x !== before.x || s.y !== before.y, moves = s.x !== after.x || s.y !== after.y;
  return moved !== moves || (moves && i % 5 === 0);
}).map(s => `${percent(s.time)}%{transform:translate(${px(s.x)}px,${px(s.y)}px)}`).join('');
const back = `100%{transform:translate(${px(samples[0].x)}px,${px(samples[0].y)}px)}`;

const months = [];
for (const { date, week } of cells) if (date.getUTCDate() === 1 && week < weeks - 1) months.push([week, date.toLocaleString('en', { month: 'short', timeZone: 'UTC' })]);
const sprite = readFileSync(new URL('knight.png', import.meta.url)).toString('base64');
const themes = {
  light: { text: '#1f2328', muted: '#59636e', levels: ['#eff2f5', '#aceebb', '#4ac26b', '#2da44e', '#116329'] },
  dark: { text: '#f0f6fc', muted: '#9198a1', levels: ['#151b23', '#033a16', '#196c2e', '#2ea043', '#56d364'] }
};
for (const [name, { text, muted, levels }] of Object.entries(themes)) {
  const squares = levels.map((fill, level) => `<g fill="${fill}">${cells.filter(c => c.level === level)
    .map(c => `<rect x="${LEFT + c.week * PITCH}" y="${TOP + c.row * PITCH}" width="${CELL}" height="${CELL}" rx="3"/>`).join('')}</g>`).join('');
  writeFileSync(new URL(`../assets/graph-${name}.svg`, import.meta.url), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img"><title>${total} contributions in the last year</title>
<style>text{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif}.p{transform:translate(${px(samples[0].x)}px,${px(samples[0].y)}px);animation:p ${px(length)}s linear infinite}.d{animation:d ${px(length)}s step-end infinite}.c{animation:c ${px(length)}s step-end infinite}@keyframes p{${path}${back}}@keyframes d{${changes(s => s.dir, s => `scaleX(${s.dir})`)}}@keyframes c{${changes(s => s.row * 8 + s.cell, s => `translate(${-64 * s.cell}px,${-80 * s.row}px)`)}}@media(prefers-reduced-motion:reduce){.p,.d,.c{animation:none}}</style>
<text x="${LEFT}" y="28" font-size="22" fill="${text}">${total} contributions in the last year</text>
${squares}
<g font-size="16" fill="${muted}">${months.map(([week, label]) => `<text x="${LEFT + week * PITCH}" y="${GROUND + 20}">${label}</text>`).join('')}</g>
<g class="p"><g class="d"><svg x="${-32 * SCALE}" y="${-70 * SCALE}" width="${64 * SCALE}" height="${80 * SCALE}" viewBox="0 0 64 80" overflow="hidden"><g class="c"><image href="data:image/png;base64,${sprite}" width="512" height="400" style="image-rendering:pixelated"/></g></svg></g></g>
</svg>
`);
}
console.log(`${total} contributions, ${weeks} weeks, ${length.toFixed(1)}s loop`);
