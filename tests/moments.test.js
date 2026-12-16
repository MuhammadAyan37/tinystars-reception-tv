// Checks how the moments slide fills its collage (the part of index.html between the
// moments-picks markers): each child gets a turn on the big photo, and the same child is never
// in two spots of the collage at once, also while the small photos change.
//   node tests/moments.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const a = html.indexOf('/* moments-picks:start'), b = html.indexOf('/* moments-picks:end */');
const code = html.slice(a, b);
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++; };
check('the collage code is marked in index.html', a > 0 && b > a);

// a fresh TV with a picture day: kids k0..k18, each with 1 to 5 photos, and one group photo
function tv(groups, perKid, shuffle) {
  const ctx = { Map, Set, String, Math, Object, Array, console };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.api = { collagePicks, swapPick, bigSwap, nextBigGroup, noteGroups, setGroup, get photos() { return moPhotos; } };', ctx);
  const ids = [], gs = [];
  for (let k = 0; k < groups; k++) for (let i = 0; i < perKid(k); i++) { ids.push('k' + k + '_' + i); gs.push('c' + k); }
  if (shuffle) for (let i = ids.length - 1; i > 0; i--) { const j = (i * 7919) % (i + 1); [ids[i], ids[j]] = [ids[j], ids[i]]; [gs[i], gs[j]] = [gs[j], gs[i]]; }
  ctx.api.noteGroups({ photos: ids, groups: gs });
  ids.forEach(id => { const url = 'blob:' + id; ctx.api.photos.push(url); ctx.api.setGroup(id, url); });
  return ctx.api;
}
const kid = u => u.replace(/^blob:/, '').split('_')[0];

{
  const t = tv(19, k => 1 + (k * 3) % 5, true), bigs = [], allShown = new Set();
  let distinct = true, swapsOk = true, changesKid = true;
  for (let visit = 0; visit < 57; visit++) {
    const shown = t.collagePicks(4, true);
    if (shown.length !== 5 || new Set(shown.map(kid)).size !== 5) distinct = false;
    bigs.push(kid(shown[0]));
    shown.forEach(u => allShown.add(u));
    // the small photos change one at a time while the slide is up (about 5 times a visit)
    const onScreen = shown.slice();
    for (let s = 0; s < 5; s++) {
      const slot = 1 + (s % 4), leaving = onScreen[slot];
      const next = t.swapPick(onScreen.filter((u, i) => i !== slot), leaving);
      if (kid(next) === kid(leaving)) changesKid = false;
      onScreen[slot] = next; allShown.add(next);
      if (new Set(onScreen.map(kid)).size !== 5) swapsOk = false;
    }
  }
  check('5 photos in each collage, 5 different children', distinct);
  const first = bigs.slice(0, 19);
  check('the big photo goes to every child once before anyone goes again', new Set(first).size === 19, new Set(first).size + ' of 19 in the first 19 visits');
  check('...and keeps going round (each child 3 times in 57 visits)', [...new Set(bigs)].every(k => bigs.filter(x => x === k).length === 3));
  check('no two visits in a row have the same child on the big photo', bigs.every((k, i) => i === 0 || k !== bigs[i - 1]));
  check('while the small photos change, still no child twice on screen', swapsOk);
  check('a changing spot always shows a different child', changesKid);
  check('every photo is on screen during the day', allShown.size === t.photos.length, allShown.size + ' of ' + t.photos.length);
}
{
  // paused on the slide: the big photo changes every 10 seconds (and small ones in between), for a long time
  const t = tv(19, k => 1 + (k * 3) % 5, true), screen = t.collagePicks(4, true), bigs = [kid(screen[0])];
  let distinct = true, moved = true, twice = 0, lastSlot = -1;
  for (let n = 0; n < 76; n++) {
    const r = t.bigSwap(screen.slice(1));
    if (Object.keys(r.swaps).some(i => 1 + +i === lastSlot)) twice++;
    if (!r || kid(r.big) === kid(screen[0])) moved = false;
    screen[0] = r.big; Object.entries(r.swaps).forEach(([i, u]) => { screen[1 + +i] = u; });
    bigs.push(kid(r.big));
    if (new Set(screen.map(kid)).size !== 5) distinct = false;
    // two small photos change before the next big one
    for (let s = 0; s < 2; s++) {
      const slot = 1 + ((n * 2 + s) % 4), leaving = screen[slot];
      screen[slot] = t.swapPick(screen.filter((u, i) => i !== slot), leaving, t.nextBigGroup()); lastSlot = slot;
      if (new Set(screen.map(kid)).size !== 5) distinct = false;
    }
  }
  check('paused on the slide: the big photo goes to another child every time it changes', moved);
  check('...every child has a turn before anyone has a second', new Set(bigs.slice(0, 19)).size === 19 && [...new Set(bigs)].every(k => bigs.filter(x => x === k).length >= 4), new Set(bigs.slice(0, 19)).size + ' of 19');
  check('...and the same child is never on screen twice, also when the big child was in a small spot', distinct);
  check('...and a small spot that just changed is never changed again by the big photo a moment later', twice === 0, twice + ' times');
}
{
  // a child with several photos gets a different one each time they are on the big photo
  const t = tv(3, () => 4, false), bigOf = {};
  for (let v = 0; v < 9; v++) { const b = t.collagePicks(4, true)[0]; (bigOf[kid(b)] = bigOf[kid(b)] || []).push(b); }
  check('a child gets a different big photo each turn', Object.values(bigOf).every(l => new Set(l).size === l.length), JSON.stringify(Object.values(bigOf).map(l => l.length)));
}
{
  // fewer children than spots (3 children, 12 photos): the collage still fills, without the same photo twice
  const t = tv(3, () => 4, false), shown = t.collagePicks(4, true);
  check('with fewer children than spots the collage still fills', shown.length === 5 && new Set(shown).size === 5);
}
{
  // a clip takes the big spot: 4 photos, 4 different children
  const t = tv(19, () => 2, true), shown = t.collagePicks(4, false);
  check('with a clip playing: 4 photos of 4 different children', shown.length === 4 && new Set(shown.map(kid)).size === 4);
}
{
  // no groups from the feed (an older feed): every photo is its own group, as before
  const ctx = { Map, Set, String, Math, Object, Array };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.api = { collagePicks, noteGroups, setGroup, get photos() { return moPhotos; } };', ctx);
  const ids = Array.from({ length: 12 }, (_, i) => 'p' + i);
  ctx.api.noteGroups({ photos: ids });
  ids.forEach(id => { ctx.api.photos.push('blob:' + id); ctx.api.setGroup(id, 'blob:' + id); });
  const one = ctx.api.collagePicks(4, true), two = ctx.api.collagePicks(4, true);
  check('without groups the photos simply take turns', one.length === 5 && two.length === 5 && one.every(u => !two.includes(u)));
}

{
  // cropping a photo around its faces (cropPos): every face stays in the part that shows
  const ctx = { Map, Set, String, Math, Object, Array };
  vm.createContext(ctx);
  vm.runInContext(code + '\nthis.cropPos = cropPos;', ctx);
  const shows = (focus, iw, ih, w, h) => {   // [top, bottom, left, right] of the part that shows, as shares of the photo
    const [px, py] = ctx.cropPos(focus, iw, ih, w, h), s = Math.max(w / iw, h / ih), v = h / (ih * s), u = w / (iw * s);
    return [py / 100 * (1 - v), py / 100 * (1 - v) + v, px / 100 * (1 - u), px / 100 * (1 - u) + u];
  };
  const inside = (f, iw, ih, w, h) => { const [t, b, l, r] = shows(f, iw, ih, w, h); return f[0] / 1000 >= t - 1e-9 && f[1] / 1000 <= b + 1e-9 && f[2] / 1000 >= l - 1e-9 && f[3] / 1000 <= r + 1e-9; };
  const tall = [3024, 4032], wide = [4032, 3024], big = [860, 700], small = [440, 340];
  const cases = [
    ['a teacher\'s face near the top of a tall photo', [60, 160, 400, 560], tall, big],
    ['a child low in a tall photo', [560, 640, 420, 560], tall, small],
    ['a child right at the bottom', [880, 960, 300, 420], tall, small],
    ['an adult and a child, one above the other', [90, 170, 380, 540], tall, small],
    ['faces near both sides of a wide photo', [400, 480, 50, 955], wide, big],
    ['a face at the very left of a wide photo', [300, 400, 0, 90], wide, small],
  ];
  cases.forEach(([name, f, [iw, ih], [w, h]]) => check('crop keeps the face in: ' + name, inside(f, iw, ih, w, h), JSON.stringify(ctx.cropPos(f, iw, ih, w, h))));
  check('crop with no faces known: the upper part of the photo', JSON.stringify(ctx.cropPos(null, 3024, 4032, 860, 700)) === '[50,25]');
  // faces spread wider than the part that shows: the top ones are kept
  const spread = [50, 950, 400, 600], [t] = shows(spread, 3024, 4032, 440, 340);
  check('faces spread over the whole height: the top ones stay in', t <= 0.05 + 1e-9, t.toFixed(3));
}
{
  // Christmas photo cards: three cards in a row that always fit the slide, the middle one big
  const ctx = { Map, Set, String, Math, Object, Array, console }; vm.createContext(ctx);
  vm.runInContext(code + '\nthis.cardSizes = cardSizes;', ctx);
  const P = 1740 / 2436, L = 2244 / 1932, row = (l, W, H) => ctx.cardSizes(l, W, H, 56);
  const fits = (s, W, H) => s.reduce((t, x) => t + x[0], 0) + 56 * (s.length - 1) <= W + 2 && s.every(x => x[1] <= H);
  const a = row([[P, 0.84], [P, 1], [P, 0.84]], 1752, 800);
  check('three tall cards: the middle one fills the height and the row fits', a[1][1] === 800 && a[0][1] === 672 && fits(a, 1752, 800), JSON.stringify(a));
  const b = row([[L, 0.84], [L, 1], [P, 0.84]], 1752, 800);
  check('wide group cards make the row smaller so it still fits', fits(b, 1752, 800) && b[1][1] < 800, JSON.stringify(b));
  check('every card keeps its shape (nothing stretched or cut)', [...a, ...b].every(([w, h], i) => { const asp = [P, P, P, L, L, P][i]; return Math.abs(w / h - asp) < 0.01; }));
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
