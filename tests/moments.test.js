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

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
