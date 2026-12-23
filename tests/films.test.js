// Checks the TV page's videos (CONFIG.films in index.html): every video in the list has all of its encrypted
// pieces in assets, and a video set to play on repeat is one of the list.
//   node tests/films.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!ok) fails++; };

const from = html.indexOf('  films: {'), to = html.indexOf('\n  ] },', from);
check('CONFIG has a films block', from > 0 && to > from);
const films = vm.runInNewContext('(' + html.slice(from + '  films: '.length, to) + '\n] })');
const list = films.list || [];
check('the list has videos, each with an id, a title, a path and a number of pieces', list.length >= 1 && list.every(f => f.id && f.title && /^assets\/[\w-]+\/m-$/.test(f.path) && f.parts > 0), list.map(f => f.id).join(','));
check('no two videos share an id or a folder', new Set(list.map(f => f.id)).size === list.length && new Set(list.map(f => f.path)).size === list.length);

for (const f of list) {
  const dir = path.join(root, path.dirname(f.path)), have = fs.existsSync(dir) ? fs.readdirSync(dir).filter(n => /^m-\d\d\.bin$/.test(n)).sort() : [];
  const want = Array.from({ length: f.parts }, (_, i) => 'm-' + String(i + 1).padStart(2, '0') + '.bin');
  check(`"${f.id}": its ${f.parts} pieces are in ${path.dirname(f.path)}, and no others`, have.join() === want.join(), have.length + ' there');
  // a piece is 12 bytes of nonce, the video's bytes and a 16-byte tag: never an empty or cut-off file
  check(`"${f.id}": every piece holds something`, have.every(n => fs.statSync(path.join(dir, n)).size > 28));
  // a video file in the open would start with "ftyp" at byte 4
  check(`"${f.id}": the pieces are not a video in the open`, have.every(n => { const b = Buffer.alloc(12); const fd = fs.openSync(path.join(dir, n), 'r'); fs.readSync(fd, b, 0, 12, 0); fs.closeSync(fd); return b.toString('latin1', 4, 8) !== 'ftyp'; }));
}

// on repeat
if (films.repeat !== undefined) {
  check('the video on repeat is one of the list', list.some(f => f.id === films.repeat), String(films.repeat));
}
check('the page knows which video repeats', /const REPEAT = FILMS\.findIndex\(f => f\.id && C\.films && f\.id === C\.films\.repeat\);/.test(html));
check('its page has no timer of its own while it repeats', /dataset\.key === "film" \? \(filmLoops\(\) \? Infinity : filmSecs\(\) \* 1000\)/.test(html));
check('after another video, the one on repeat is next', /film\.turn = film\.want >= 0 \? film\.want : REPEAT >= 0 \? REPEAT : film\.turn \+ 1;/.test(html));
check('an edit to the page is picked up between two plays', /if \(film\.fresh\) \{ film\.fresh\(\); return; \}/.test(html) && /film\.fresh = filmLoops\(\) \? fresh : null;/.test(html));
check('the phone remote is told when a video is on repeat, and says so', /rp: filmLoops\(\) \? 1 : 0/.test(html) && /rp: !!m\.rp/.test(fs.readFileSync(path.join(root, 'control.html'), 'utf8')));

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
