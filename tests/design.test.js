// Checks the TV page's design of the day (CONFIG.design in index.html): each weekday gets its look,
// weekends use the weekend one, ?design= previews a look, and every look has its styles on the page.
//   node tests/design.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!ok) fails++; };

// the design settings from CONFIG
const line = html.match(/^\s*design: (\{.*\}),\s*$/m);
check('CONFIG has a design line', !!line);
const cfg = vm.runInNewContext('(' + line[1] + ')');

// the part of the page that picks the look
const block = html.slice(html.indexOf('/* design-pick:start'), html.indexOf('/* design-pick:end */'));
const ctx = {};
vm.createContext(ctx);
vm.runInContext(block + '\nthis.designFor = designFor; this.DESIGNS = DESIGNS;', ctx);
const { designFor, DESIGNS } = ctx;
const day = (y, m, d) => ({ y, m, d });   // 2026-12-07 is a Monday

check('five looks', DESIGNS.length === 5, DESIGNS.join(','));
const week = [7, 8, 9, 10, 11].map(d => designFor(day(2026, 12, d), cfg, ''));
check('Monday to Friday each have their own look', new Set(week).size === 5, week.join(','));
check('the week runs night, paper, playroom, block, spotlight', week.join(',') === 'night,paper,playroom,block,spotlight');
check('today (Friday 4 December 2026) is spotlight', designFor(day(2026, 12, 4), cfg, '') === 'spotlight');
check('Saturday and Sunday use the weekend look', designFor(day(2026, 12, 5), cfg, '') === cfg.weekend && designFor(day(2026, 12, 6), cfg, '') === cfg.weekend);
check('the turn carries over months and years', designFor(day(2027, 1, 1), cfg, '') === 'spotlight' && designFor(day(2027, 1, 4), cfg, '') === 'night');
check('on: false keeps the night look every day', [7, 8, 9, 10, 11].every(d => designFor(day(2026, 12, d), { ...cfg, on: false }, '') === 'night'));
check('?design=paper shows paper on any day', designFor(day(2026, 12, 4), cfg, 'paper') === 'paper' && designFor(day(2026, 12, 4), { ...cfg, on: false }, 'Paper') === 'paper');
check('?design=wednesday shows Wednesday\'s look', designFor(day(2026, 12, 4), cfg, 'wednesday') === 'playroom');
check('an unknown ?design is ignored', designFor(day(2026, 12, 8), cfg, 'rainbow') === 'paper');
check('an unknown look in CONFIG falls back to night', designFor(day(2026, 12, 8), { tuesday: 'nope' }, '') === 'night');
check('missing CONFIG falls back to night', designFor(day(2026, 12, 8), undefined, '') === 'night');

// every look named in CONFIG is a real look, and every look but night has its styles
const named = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'weekend'].map(k => cfg[k]);
check('CONFIG only names real looks', named.every(n => DESIGNS.includes(n)), named.join(','));
for (const d of DESIGNS.filter(n => n !== 'night')) {
  const rules = (html.match(new RegExp('body\\.d-' + d + '\\b', 'g')) || []).length;
  check('the ' + d + ' look has its styles', rules >= 40, rules + ' rules');
}
check('the welcome and menu slides change layout in every look',
  DESIGNS.filter(n => n !== 'night').every(d => new RegExp('body\\.d-' + d + ' \\.s1(top)?[{ ]').test(html) && new RegExp('body\\.d-' + d + ' \\.meal[{ .]').test(html)));
check('the page loads the fonts the looks use', ['Fraunces', 'Nunito', 'Sora', 'Outfit'].every(f => html.includes('family=' + f)));
check('the look is set each day', /function renderDayContent\(t\) \{\s*applyDesign\(t\);/.test(html));

// light looks: no white-only text left on a light page
for (const d of ['paper', 'playroom']) {
  check('the ' + d + ' look switches the text to dark', new RegExp('body\\.d-' + d + '\\{--ink:#[0-3]').test(html));
}
check('light looks fix the light-only text colours', ['he-quote', 'bdkids.n1 p', 'tli.hl .when', 'bdday.later', 'tg'].every(c => html.includes('body:is(.d-paper,.d-playroom) .' + c)));

// the Merry Christmas slide: in the slide order, only in the Christmas season, styled in every look
const slidesLine = html.match(/^\s*slides: (\[.*?\]),/m);
const order = slidesLine ? vm.runInNewContext(slidesLine[1]) : [];
check('the Christmas slide comes right after the welcome', order[0] === 'welcome' && order[1] === 'christmas', order.join(','));
check('the Christmas slide has its place on the page', /<section class="slide" data-key="christmas">/.test(html));
check('outside the Christmas season the slide is left out', html.includes('C.slides.filter(k => k !== "christmas" || XMAS)'));
check('the Christmas slide is drawn on every visit', /if \(curKey === "christmas"\) \{ try \{ renderXmasSlide\(now\(\)\); \} catch/.test(html));
check('each look has Christmas colours', ['paper', 'playroom', 'block', 'spotlight'].every(d => html.includes('body.xmas.d-' + d + '{')));

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
