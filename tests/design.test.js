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
check('the week runs night, paper, block, playroom, spotlight', week.join(',') === 'night,paper,block,playroom,spotlight');
check('today (Friday 4 December 2026) is spotlight', designFor(day(2026, 12, 4), cfg, '') === 'spotlight');
check('Saturday and Sunday use the weekend look', designFor(day(2026, 12, 5), cfg, '') === cfg.weekend && designFor(day(2026, 12, 6), cfg, '') === cfg.weekend);
check('the turn carries over months and years', designFor(day(2027, 1, 1), cfg, '') === 'spotlight' && designFor(day(2027, 1, 4), cfg, '') === 'night');
check('on: false keeps the night look every day', [7, 8, 9, 10, 11].every(d => designFor(day(2026, 12, d), { ...cfg, on: false }, '') === 'night'));
check('?design=paper shows paper on any day', designFor(day(2026, 12, 4), cfg, 'paper') === 'paper' && designFor(day(2026, 12, 4), { ...cfg, on: false }, 'Paper') === 'paper');
check('?design=wednesday shows Wednesday\'s look', designFor(day(2026, 12, 4), cfg, 'wednesday') === 'block');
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
// (the Ugly Sweater Day slide sits between them in the list, and is on screen on that one day only)
const usual = order.filter(k => k !== 'sweater' && k !== 'pajama');
check('the Christmas slide comes right after the welcome', usual[0] === 'welcome' && usual[1] === 'christmas', order.join(','));
check('the Christmas slide has its place on the page', /<section class="slide" data-key="christmas">/.test(html));
check('outside the Christmas season the slide is left out', html.includes('(k !== "christmas" || XMAS)'));

// Story time is switched off: it is out of the slide order, and the page still runs without it
check('Story time is not in the slide order', !order.includes('story'), order.join(','));
check('the story code does nothing when its page is not there', /function renderStory\(t, comingUp\) \{\s*if \(!\$\("stTitle"\)\) return;/.test(html));

// Holidays at Tiny Stars: the December activities, in place of weekly learning in the Christmas season
check('the holidays slide sits just before weekly learning', order.indexOf('holidays') === order.indexOf('learning') - 1, order.join(','));
check('the holidays slide has its place on the page', /<section class="slide" data-key="holidays">/.test(html));
check('holidays only show in the Christmas season and then replace weekly learning',
  html.includes('const HOLS = XMAS &&') && html.includes('(k !== "holidays" || HOLS)') && html.includes('(k !== "learning" || !HOLS'));
const hb = html.slice(html.indexOf('  holidays: {'), html.indexOf('\n  },', html.indexOf('  holidays: {')) + 4);
const hol = vm.runInNewContext('({' + hb.trim().replace(/,$/, '') + '})').holidays;
const wd = iso => new Date(iso + 'T12:00:00Z').getUTCDay();
check('every holiday activity is on a weekday', hol.days.every(x => wd(x.date) >= 1 && wd(x.date) <= 5), hol.days.map(x => x.date).join(','));
check('the activities run Dec 14 to Dec 24', hol.days[0].date === '2026-12-14' && hol.days[hol.days.length - 1].date === '2026-12-24' && hol.days.length === 9);
check('families are invited on Dec 18 and Dec 22', hol.days.filter(x => x.join).map(x => x.date).join(',') === '2026-12-18,2026-12-22');
check('every activity has a title and a known icon', hol.days.every(x => x.title && new RegExp('\\n  ' + x.icon + ":'").test(html)));
check('the holidays page always shows in the green look', hol.design === 'block' && html.includes('curKey === "holidays" && C.holidays && DESIGNS.includes(C.holidays.design)') && html.includes('applyDesign(now());   // the holidays page'));
check('closed Dec 25 to Jan 1, back Jan 4', hol.closed.from === '2026-12-25' && hol.closed.to === '2027-01-01' && hol.closed.back === '2027-01-04');
check('the Christmas slide is drawn on every visit', /if \(curKey === "christmas"\) \{ try \{ renderXmasSlide\(now\(\)\); \} catch/.test(html));
check('each look has Christmas colours', ['paper', 'playroom', 'block', 'spotlight'].every(d => html.includes('body.xmas.d-' + d + '{')));

// the Christmas countdown: in the slide order, only until Christmas Eve, and its days and numbers
check('the countdown slide is in the order and has its place on the page', order.includes('countdown') && /<section class="slide" data-key="countdown">/.test(html));
check('the countdown only shows in the Christmas season until Christmas Eve', html.includes('const CDOWN = HOLS && cdSleeps(now()) >= 1') && html.includes('(k !== "countdown" || CDOWN)'));
{
  const a = html.indexOf('/* countdown-pick:start'), b = html.indexOf('/* countdown-pick:end */');
  const ctx = {}; vm.createContext(ctx);
  vm.runInContext(html.slice(a, b) + '\nthis.api = { cdSleeps, cdDays, cdFill, cdFamilies, cdCrop };', ctx);
  const api = ctx.api, T = iso => { const [y, m, d] = iso.split('-').map(Number); return { y, m, d, iso }; };
  const DN = ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"], MN = ["January","February","March","April","May","June","July","August","September","October","November","December"];
  check('sleeps until Christmas: 8 on Dec 17, 1 on Christmas Eve, 0 on Christmas Day and in January', api.cdSleeps(T('2026-12-17')) === 8 && api.cdSleeps(T('2026-12-24')) === 1 && api.cdSleeps(T('2026-12-25')) === 0 && api.cdSleeps(T('2027-01-02')) === 0);
  const ds = api.cdDays(T('2026-12-17'), hol);
  check('the timeline: every holiday day with its short name, then Christmas Day', ds.length === hol.days.length + 1 && ds[ds.length - 1].xm && ds.slice(0, -1).every((x, i) => x.label === (hol.days[i].short || hol.days[i].title)) && hol.days.every(x => x.short && x.short.length <= 24));
  check('the timeline: days before today are done, today is marked', ds.filter(x => x.state === 'past').length === 3 && ds[3].state === 'now' && ds[3].date === '2026-12-17');
  check('the gold line reaches today, or halfway to the next day on a weekend', Math.abs(api.cdFill(ds) - 3 / 9) < 1e-9 && Math.abs(api.cdFill(api.cdDays(T('2026-12-19'), hol)) - 4.5 / 9) < 1e-9);
  const f1 = api.cdFamilies(T('2026-12-17'), hol, DN, MN), f2 = api.cdFamilies(T('2026-12-19'), hol, DN, MN), f3 = api.cdFamilies(T('2026-12-23'), hol, DN, MN);
  check('families: tomorrow for Ugly Sweater Day, then Tuesday for cookies, then the closure', f1.when === 'tomorrow' && f1.title === 'Ugly Sweater Day' && f2.when === 'on Tuesday' && /Cookie/.test(f2.title) && !!f3.closed, JSON.stringify([f1, f2, f3]));
  const c = api.cdCrop(null, 1512, 2016, 200), cf = api.cdCrop([300, 400, 450, 550], 1512, 2016, 200);
  const covers = x => x.w >= 200 && x.h >= 200 && x.x <= 0 && x.y <= 0 && x.x + x.w >= 200 && x.y + x.h >= 200;
  check('the ornament photo always fills the circle, and centres on the face when it is known', covers(c) && covers(cf) && Math.abs((100 - cf.x) / cf.w - 0.5) < 0.02 && Math.abs((100 - cf.y) / cf.h - 0.35) < 0.02, JSON.stringify([c, cf]));
}

// Ugly Sweater Day: its slide comes right after the welcome slide, shows on that day only, and has its knitted backdrop
{
  const slidesLine = html.match(/^\s*slides: (\[[^\]]*\])/m);
  const order = slidesLine ? vm.runInNewContext(slidesLine[1]) : [];
  check('the sweater slide comes right after the welcome slide', order[0] === 'welcome' && order[1] === 'sweater', order.slice(0, 3).join(','));
  check('the page has the sweater slide and its label', /<section class="slide" data-key="sweater"/.test(html) && ['swKick', 'swText', 'swJoin'].every(id => html.includes('id="' + id + '"')));
  const pick = html.match(/const sweaterDay = (t => .*);\s*$/m);
  check('the page knows which day is Ugly Sweater Day', !!pick);
  const hol = vm.runInNewContext('(' + html.slice(html.indexOf('holidays: {') + 10, html.indexOf('// ---------- Slide 5')).replace(/,\s*$/, '') + ')');
  const sweaterDay = vm.runInNewContext('(C => ' + pick[1] + ')')({ holidays: hol });
  const is = iso => !!sweaterDay({ iso });
  check('it shows on Friday 18 December 2026 and on no other day', is('2026-12-18') && !is('2026-12-17') && !is('2026-12-19') && !is('2027-12-18'));
  check('the filter leaves the slide out on other days', /k !== "sweater" \|\| SWDAY/.test(html) && /const SWDAY = SWQ \? SWQ === "1" : !!sweaterDay\(now\(\)\)/.test(html));
  const jpg = path.join(__dirname, '..', 'assets', 'sweater-day.jpg');
  check('the knitted backdrop is in assets, and the page uses it', fs.existsSync(jpg) && fs.statSync(jpg).size > 200000 && html.includes('url(assets/sweater-day.jpg)'));
}

// Pajama Day: its slide comes after the sweater slide, shows on that day only, and has its flannel backdrop
{
  const slidesLine = html.match(/^\s*slides: (\[[^\]]*\])/m);
  const order = slidesLine ? vm.runInNewContext(slidesLine[1]) : [];
  check('the pajama slide comes right after the sweater slide', order[1] === 'sweater' && order[2] === 'pajama', order.slice(0, 4).join(','));
  check('the page has the pajama slide and its label', /<section class="slide" data-key="pajama"/.test(html) && ['pjKick', 'pjText', 'pjMore'].every(id => html.includes('id="' + id + '"')));
  const pick = html.match(/const pajamaDay = (t => .*);\s*$/m);
  check('the page knows which day is Pajama Day', !!pick);
  const hol = vm.runInNewContext('(' + html.slice(html.indexOf('holidays: {') + 10, html.indexOf('// ---------- Slide 5')).replace(/,\s*$/, '') + ')');
  const pajamaDay = vm.runInNewContext('(C => ' + pick[1] + ')')({ holidays: hol });
  const is = iso => !!pajamaDay({ iso });
  check('it shows on Wednesday 23 December 2026 and on no other day', is('2026-12-23') && !is('2026-12-22') && !is('2026-12-24') && !is('2026-12-18'));
  check('the filter leaves the slide out on other days', /k !== "pajama" \|\| PJDAY/.test(html) && /const PJDAY = PJQ \? PJQ === "1" : !!pajamaDay\(now\(\)\)/.test(html));
  const jpg = path.join(__dirname, '..', 'assets', 'pajama-day.jpg');
  check('the flannel backdrop is in assets, and the page uses it', fs.existsSync(jpg) && fs.statSync(jpg).size > 150000 && html.includes('url(assets/pajama-day.jpg)'));
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
