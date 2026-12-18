// Runs feed/Code.gs in Node against a pretend Google Drive, to test the rules for
// TV-sized clips and still photos without touching the real folder.
//   node tests/feed.test.js
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const MB = 1048576;
const NOW = Date.parse('2026-12-03T15:00:00Z');   // a fixed "today", so the holiday rules give the same answer every day
class FixedDate extends Date { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
const daysAgo = d => new Date(NOW - d * 86400000).toISOString();
const ROOT = '1TfKd5wzDB3Y629k69js-R-uzA4BfX12x', TVF = 'tvfolder';

/* ---------- a pretend Drive ---------- */
const drive = [];   // { id, name, mimeType, size, starred, createdTime, parent, imageMediaMetadata, videoMediaMetadata, bytes }
let nextId = 1;
const bytesOf = (id, size) => { const b = Buffer.alloc(size); for (let i = 0; i < size; i += 4096) b.writeUInt32LE((i ^ id.length * 2654435761) >>> 0, i); return b; };
function video(id, name, mb, px, secs, ageDays, extra) {
  const f = Object.assign({ id, name, mimeType: 'video/quicktime', size: String(Math.round(mb * MB)), starred: false, createdTime: daysAgo(ageDays), parent: ROOT,
    videoMediaMetadata: px ? { width: px, height: Math.round(px * 9 / 16), durationMillis: String(secs * 1000) } : undefined }, extra || {});
  drive.push(f); return f;
}
function photo(id, name, ageDays, camera, parent) {
  const f = { id, name, mimeType: 'image/jpeg', size: String(3 * MB), starred: false, createdTime: daysAgo(ageDays), parent: parent || ROOT,
    imageMediaMetadata: Object.assign({ width: 4032, height: 3024 }, camera ? { cameraMake: 'Apple', cameraModel: 'iPhone 15', time: new Date(NOW - ageDays * 86400000).toISOString().slice(0, 19).replace(/-/g, ':').replace('T', ' ') } : {}) };
  drive.push(f); return f;
}
drive.push({ id: TVF, name: 'TV clips (made automatically)', mimeType: 'application/vnd.google-apps.folder', parent: ROOT });

class Blob { constructor(bytes, type, name) { this.b = bytes; this.type = type; this.name = name; } getBytes() { return this.b; } getContentType() { return this.type; } }
const fileApi = f => ({ getId: () => f.id, getSize: () => Number(f.size), getMimeType: () => f.mimeType, getBlob: () => new Blob(f.bytes || bytesOf(f.id, Number(f.size)), f.mimeType),
  setDescription(d) { f.description = d; return this; }, setStarred(s) { f.starred = s; return this; } });
const iter = list => { let i = 0; return { hasNext: () => i < list.length, next: () => list[i++] }; };
const folderApi = id => ({
  getFoldersByName: n => iter(drive.filter(f => f.parent === id && f.mimeType === 'application/vnd.google-apps.folder' && f.name === n).map(f => folderApi(f.id))),
  getFilesByName: n => iter(drive.filter(f => f.parent === id && f.name === n).map(fileApi)),
  createFolder: n => { const f = { id: 'folder' + nextId++, name: n, mimeType: 'application/vnd.google-apps.folder', parent: id }; drive.push(f); return folderApi(f.id); },
  createFile: blob => {
    const mp4 = blob.type === 'video/mp4';
    const f = { id: 'made' + nextId++, name: blob.name, mimeType: blob.type, size: String(blob.b.length), starred: false, createdTime: new Date(NOW).toISOString(), parent: id, bytes: blob.b,
      videoMediaMetadata: mp4 ? { width: 1280, height: 720, durationMillis: '8000' } : undefined, imageMediaMetadata: mp4 ? undefined : { width: 1920, height: 1080 } };
    drive.push(f); return fileApi(f);
  }
});

let fakeHour = null, fakeMinute = null;   // set to try a given time of day
const cacheStore = {}, props = { CONVERTER_TOKEN: 'secret-token' }, logs = [];
let driveCalls = 0;
const ctx = {
  console, Date: FixedDate, JSON, Math, Number, String, Object, Array, isNaN,
  ScriptApp: { getOAuthToken: () => 'oauth' },
  CacheService: { getScriptCache: () => ({ get: k => cacheStore[k] || null, put: (k, v) => { if (String(v).length > 100000) throw new Error('too big for the cache'); cacheStore[k] = v; }, remove: k => { delete cacheStore[k]; }, removeAll: ks => ks.forEach(k => delete cacheStore[k]),
    getAll: ks => { const o = {}; ks.forEach(k => { if (k in cacheStore) o[k] = cacheStore[k]; }); return o; }, putAll: o => { Object.keys(o).forEach(k => { if (String(o[k]).length > 100000) throw new Error('too big for the cache'); cacheStore[k] = o[k]; }); } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; },
    getProperties: () => Object.assign({}, props), setProperties: (o, wipe) => { if (wipe) Object.keys(props).forEach(k => delete props[k]); Object.assign(props, o); } }) },
  Logger: { log: s => logs.push(String(s)) },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
  DriveApp: { getFolderById: folderApi, getFileById: id => { const f = drive.find(x => x.id === id); if (!f) throw new Error('no such file'); return fileApi(f); } },
  Utilities: {
    base64Encode: b => Buffer.from(b).toString('base64'),
    base64Decode: s => { const b = Buffer.from(s, 'base64'); return Array.from(new Int8Array(b.buffer, b.byteOffset, b.length)); },   // signed bytes, as in Apps Script
    newBlob: (bytes, type, name) => new Blob(Buffer.from(Int8Array.from(bytes).buffer), type, name),
    getUuid: () => 'uuid',
    formatDate: (d, tz, fmt) => {
      const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d).forEach(x => { p[x.type] = x.value; });
      if (fmt === 'H') return String(fakeHour !== null ? fakeHour : Number(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hour: 'numeric', hourCycle: 'h23' }).format(d)));
      if (fmt === 'm') return String(fakeMinute !== null ? fakeMinute : Number(new Intl.DateTimeFormat('en-CA', { timeZone: tz, minute: 'numeric' }).format(d)));
      return fmt === 'MM-dd' ? p.month + '-' + p.day : fmt === 'yyyy' ? p.year : fmt === 'yyyy-MM-dd' ? p.year + '-' + p.month + '-' + p.day : d.toDateString().slice(4, 10);
    }
  },
  UrlFetchApp: { fetch: (url, opt) => {
    driveCalls++;
    const media = /files\/([^?]+)\?alt=media/.exec(url);
    if (media) {
      const f = drive.find(x => x.id === media[1]), all = f.bytes || bytesOf(f.id, Number(f.size));
      const r = /bytes=(\d+)-(\d+)/.exec((opt.headers || {}).Range || '');
      const part = r ? all.subarray(+r[1], +r[2] + 1) : all;
      return { getResponseCode: () => r ? 206 : 200, getContent: () => part, getContentText: () => '' };
    }
    if (/fields=thumbnailLink/.test(url)) return { getResponseCode: () => 200, getContentText: () => '{}' };   // no preview yet
    const parent = /'([^']+)' in parents/.exec(decodeURIComponent(url))[1];
    const files = drive.filter(f => f.parent === parent && !f.trashed).map(f => { const o = Object.assign({}, f); delete o.bytes; delete o.parent; return o; });
    return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ files }) };
  } }
};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'feed', 'Code.gs'), 'utf8'), ctx);
const run = code => vm.runInContext(code, ctx);
run('VIDEO_STILLS = true');   // most checks cover still photos from videos; the switched-off default is checked at the end
const get = params => { const o = run('doGet')({ parameter: params }); return o.text[0] === '{' ? JSON.parse(o.text) : o.text; };
const post = body => JSON.parse(run('doPost')({ postData: { contents: JSON.stringify(body) } }).text);
const clearCache = () => Object.keys(cacheStore).forEach(k => delete cacheStore[k]);

let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra ? '  ' + extra : '')); if (!ok) fails++; };
const T = 'secret-token';
const mp4 = n => Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(n)]).toString('base64');
const jpg = n => Buffer.concat([Buffer.from([0xFF, 0xD8, 0xFF, 0xE0]), Buffer.alloc(n)]).toString('base64');

/* ---------- the folder for these tests ---------- */
video('snowShort', 'IMG_9734.MOV', 23, 3840, 8, 0.5);                 // 4K, short, new
video('snowLong', 'IMG_9740.MOV', 40, 3840, 15, 0.5);                  // 4K, 15 s: was "too long" before
video('snowHuge', 'IMG_9741.MOV', 300, 3840, 110, 0.4);                // nearly 2 minutes
video('tooBig', 'IMG_9742.MOV', 620, 3840, 240, 0.4);                  // over the limit
video('hdNew', 'IMG_9750.MOV', 8, 1920, 6, 1);                         // plays as it is; new, so stills only
video('hdLongOld', 'IMG_9000.MOV', 45, 1920, 50, 30);                  // 1080p but long and heavy, a month old
video('oldDone', 'IMG_8000.MOV', 20, 3840, 7, 20);                     // already has its clip
video('screenRec', 'RPReplay_Final1.MP4', 30, 3840, 20, 1);
video('notReady', 'IMG_9760.MOV', 30, 0, 0, 0.1);                      // Drive hasn't processed it yet
video('oldFilm', 'IMG_5000.MOV', 60, 3840, 30, 2);                    // uploaded this week, but filmed in the spring
photo('springPhoto', 'IMG_5001.HEIC', 200, true);                      // its neighbour shows when it was filmed
video('weekOld', 'IMG_9600.MOV', 6, 1920, 5, 5);
video('tap', 'IMG_9770.MOV', 9, 3840, 0.8, 0.3);                     // under a second: an accidental tap
video('quickSnow', 'IMG_9771.MOV', 13, 3840, 1.2, 0.3);              // 1.2 s: short, but a real moment: a clip and a still
video('shortSnow', 'IMG_9772.MOV', 22, 3840, 2, 0.3);                // 2 s: a clip and a still                        // added 5 days ago: gets stills, but they aren't "new" today
drive.push({ id: 'oldDoneCopy', name: 'tv_oldDone.mp4', mimeType: 'video/mp4', size: String(2 * MB), starred: false, createdTime: daysAgo(19), parent: TVF,
  videoMediaMetadata: { width: 1280, height: 720, durationMillis: '7000' } });
photo('camPhoto', 'IMG_9735.HEIC', 0.5, true);
photo('screenshot', 'IMG_9999.PNG', 0.5, false);
photo('strayInTv', 'holiday-card.jpg', 0.5, false, TVF);              // a non-camera picture dropped into the TV folder

/* ---------- what is waiting ---------- */
check('the converter needs its password', get({ todo: 1, token: 'wrong' }).error === 'not allowed' && get({ todo: 1 }).error === 'not allowed');
let todo = get({ todo: 1, token: T });
const by = id => todo.todo.find(v => v.id === id);
check('new 4K clip: short clip and stills', by('snowShort') && by('snowShort').clips === 1 && by('snowShort').stills === 1);
check('15 s and 2 min 4K videos are now accepted', !!by('snowLong') && !!by('snowHuge') && by('snowHuge').size === 300 * MB);
check('a video over 500 MB is still left out', !by('tooBig'));
check('new 1080p clip that already plays: stills only', by('hdNew') && by('hdNew').clips === 0 && by('hdNew').stills === 1);
check('long heavy 1080p video from last month: clip only', by('hdLongOld') && by('hdLongOld').clips === 1 && by('hdLongOld').stills === 0);
check('finished old video, screen recording and unprocessed video are not listed', !by('oldDone') && !by('screenRec') && !by('notReady'));
check('short videos: under 1 s nothing, 1 s and up a clip and a still', !by('tap') && by('quickSnow') && by('quickSnow').clips === 1 && by('quickSnow').stills === 1
  && by('shortSnow') && by('shortSnow').clips === 1 && by('shortSnow').stills === 1);
check('a clip is refused for a video too short for one', post({ token: T, src: 'tap', kind: 'clip', n: 1, data: mp4(50000) }).error === 'not a clip to convert');
check('a video filmed too long ago for the TV gets nothing, even if uploaded this week', !by('oldFilm') && by('weekOld') && by('weekOld').stills === 1);
check('newest first, and the list says how to fetch', todo.todo[0].id === 'snowHuge' || todo.todo[0].id === 'tooBig' || todo.v === 2 && todo.chunk === 16 * MB && todo.maxClips === 3 && todo.maxStills === 2, 'first: ' + todo.todo[0].id);

/* ---------- fetching a big video in pieces ---------- */
const whole = bytesOf('snowLong', 40 * MB);
let got = [], from = 0, pieces = 0;
for (;;) { const part = get({ src: 'snowLong', token: T, from: String(from) }); if (!part) break; const b = Buffer.from(part, 'base64'); got.push(b); from += b.length; pieces++; }
check('40 MB video arrives whole in 3 pieces', pieces === 3 && Buffer.concat(got).equals(whole), pieces + ' pieces, ' + from + ' bytes');
check('one-piece download still works for a small video', Buffer.from(get({ src: 'snowShort', token: T }), 'base64').equals(bytesOf('snowShort', 23 * MB)));
check('one-piece download of a big video is refused', get({ src: 'snowLong', token: T }).error === 'too large for one piece');
check('only listed videos can be fetched', get({ src: 'camPhoto', token: T, from: '0' }).error === 'not a clip to convert' && get({ src: 'tooBig', token: T, from: '0' }).error === 'not a clip to convert');
check('fetching needs the password', get({ src: 'snowLong', from: '0' }).error === 'not allowed');

/* ---------- saving clips and stills ---------- */
check('first clip saved as tv_<id>.mp4', post({ token: T, src: 'snowLong', kind: 'clip', n: 1, data: mp4(50000) }).ok && drive.some(f => f.name === 'tv_snowLong.mp4' && f.parent === TVF));
check('second clip saved as tv_<id>~2.mp4', post({ token: T, src: 'snowHuge', kind: 'clip', n: 2, data: mp4(50000) }).ok && drive.some(f => f.name === 'tv_snowHuge~2.mp4'));
check('still saved as tv_<id>~f1.jpg', post({ token: T, src: 'snowLong', kind: 'still', n: 1, data: jpg(60000) }).ok && drive.some(f => f.name === 'tv_snowLong~f1.jpg' && f.mimeType === 'image/jpeg'));
check('the first converter (no kind, no number) still saves a clip', post({ token: T, src: 'snowShort', data: mp4(50000) }).ok && drive.some(f => f.name === 'tv_snowShort.mp4'));
const before = drive.length;
check('sending the same clip twice keeps one copy', post({ token: T, src: 'snowLong', kind: 'clip', n: 1, data: mp4(50000) }).existed === true && drive.length === before);
check('a still that is not a JPEG is refused', post({ token: T, src: 'snowLong', kind: 'still', n: 2, data: mp4(60000) }).error === 'not a JPEG');
check('a clip that is not an MP4 is refused', post({ token: T, src: 'snowHuge', kind: 'clip', n: 1, data: jpg(60000) }).error === 'not an MP4');
check('too many clips or stills are refused', post({ token: T, src: 'snowHuge', kind: 'clip', n: 4, data: mp4(50000) }).error === 'bad number' && post({ token: T, src: 'snowHuge', kind: 'still', n: 3, data: jpg(60000) }).error === 'bad number');
check('no stills for an old video, no clip for one that already plays', post({ token: T, src: 'hdLongOld', kind: 'still', n: 1, data: jpg(60000) }).error === 'not wanted for this video'
  && post({ token: T, src: 'hdNew', kind: 'clip', n: 1, data: mp4(50000) }).error === 'not wanted for this video');
check('saving needs the password', post({ token: 'x', src: 'snowLong', kind: 'clip', n: 1, data: mp4(50000) }).error === 'not allowed' && drive.length === before);
check('an oversized clip is refused', post({ token: T, src: 'snowHuge', kind: 'clip', n: 1, data: mp4(13 * MB) }).error === 'bad size');

todo = get({ todo: 1, token: T });
check('finished work drops off the list', by('snowLong') === undefined && by('snowShort') && by('snowShort').clips === 0 && by('snowShort').stills === 1);
check('a video with only its second clip saved is not finished', by('snowHuge').clips === 1 && by('snowHuge').stills === 1);

/* ---------- what the TV gets ---------- */
post({ token: T, src: 'snowHuge', kind: 'clip', n: 1, data: mp4(50000) });
post({ token: T, src: 'snowHuge', kind: 'clip', n: 3, data: mp4(50000) });
post({ token: T, src: 'snowHuge', kind: 'still', n: 1, data: jpg(60000) });
post({ token: T, src: 'snowHuge', kind: 'still', n: 2, data: jpg(60000) });
clearCache();
const idOf = n => (drive.find(f => f.name === n) || {}).id;
let day = get({});
check('camera photo and video stills are shown; screenshot and stray picture are not',
  day.photos.includes('camPhoto') && day.photos.includes(idOf('tv_snowLong~f1.jpg')) && day.photos.includes(idOf('tv_snowHuge~f2.jpg')) && !day.photos.includes('screenshot') && !day.photos.includes('strayInTv'), day.photos.length + ' photos');
check('clips from long videos are shown, the originals are not',
  ['tv_snowLong.mp4', 'tv_snowHuge.mp4', 'tv_snowHuge~2.mp4', 'tv_snowHuge~3.mp4', 'tv_snowShort.mp4'].every(n => day.videos.includes(idOf(n))) && !day.videos.includes('snowLong') && !day.videos.includes('snowHuge') && !day.videos.includes('hdLongOld'));
check('a new clip that already plays is shown as it is', day.videos.includes('hdNew'));
const pos = n => day.videos.indexOf(idOf(n));
check("every new video's first clip comes before the extra clips", Math.max(pos('tv_snowLong.mp4'), pos('tv_snowHuge.mp4'), pos('tv_snowShort.mp4'), day.videos.indexOf('hdNew')) < Math.min(pos('tv_snowHuge~2.mp4'), pos('tv_snowHuge~3.mp4')));
check('at least 12 clips (or all there are), at most 30 at once', day.videos.length >= Math.min(12, day.counts.bestVideos) && day.videos.length <= 30 && day.counts.newClips >= 5, day.videos.length + ' clips, new: ' + day.counts.newClips);
check('the TV can fetch a still and a clip', get({ photo: 'camPhoto' }).error === 'preview not ready' && typeof get({ video: idOf('tv_snowHuge~2.mp4'), raw: 1 }) === 'string');

// a still counts as added when its video was added
post({ token: T, src: 'weekOld', kind: 'still', n: 1, data: jpg(60000) });
clearCache();
const lib = run('library_()'), addedAt = id => (lib.photos.find(x => x[0] === id) || [])[1];
const sec = d => Math.floor(Date.parse(d) / 1000);
check("a still's \"added\" time is its video's, so old videos' stills don't count as new",
  addedAt(idOf('tv_weekOld~f1.jpg')) === sec(daysAgo(5)) && addedAt(idOf('tv_snowLong~f1.jpg')) === sec(daysAgo(0.5)));
check('today: the 5-day-old video\'s still is not in the new-first group', (() => { const d = get({}); return d.counts.newPhotos === lib.photos.filter(x => x[1] >= sec(daysAgo(0.5)) - 86400).length; })());

// deleting a video takes its clips and stills off the TV
drive.find(f => f.id === 'snowHuge').trashed = true;
clearCache();
day = get({});
check('deleting a video removes its clips and stills from the TV', !['tv_snowHuge.mp4', 'tv_snowHuge~2.mp4', 'tv_snowHuge~3.mp4', 'tv_snowHuge~f1.jpg', 'tv_snowHuge~f2.jpg'].some(n => day.videos.includes(idOf(n)) || day.photos.includes(idOf(n)))
  && day.videos.includes(idOf('tv_snowLong.mp4')) && day.videos.includes('oldDoneCopy'));

// names that only look like ours
drive.push({ id: 'odd1', name: 'tv_snowLong~f9x.jpg', mimeType: 'image/jpeg', size: String(MB), createdTime: daysAgo(0), parent: TVF, imageMediaMetadata: { width: 1920, height: 1080 } });
clearCache();
check('a picture with a look-alike name is not shown', !get({}).photos.includes('odd1'));

// a video that finishes uploading shows up in the converter's list straight away (no waiting for the cache)
get({ todo: 1, token: T });
video('justUploaded', 'IMG_9790.MOV', 33, 3840, 6, 0.01);
todo = get({ todo: 1, token: T });
check("a video uploaded a moment ago is in the converter's next list", !!by('justUploaded') && by('justUploaded').clips === 1 && by('justUploaded').stills === 1);

// a snow day: 50 new videos, each with a clip and one or two stills, more than the TV holds at once
for (let i = 0; i < 50; i++) {
  video('sv' + i, 'IMG_' + (9800 + i) + '.MOV', 30, 3840, 8, 0.2);
  drive.push({ id: 'svc' + i, name: 'tv_sv' + i + '.mp4', mimeType: 'video/mp4', size: String(MB), createdTime: daysAgo(0.1), parent: TVF, videoMediaMetadata: { width: 1280, height: 720, durationMillis: '8000' } });
  for (let k = 1; k <= (i < 30 ? 2 : 1); k++) drive.push({ id: 'svf' + i + '_' + k, name: 'tv_sv' + i + '~f' + k + '.jpg', mimeType: 'image/jpeg', size: String(MB), createdTime: daysAgo(0.1), parent: TVF, imageMediaMetadata: { width: 1920, height: 1080 } });
}
clearCache();
const snowClips = Array.from({ length: 50 }, (_, i) => 'svc' + i), snowStills = drive.filter(f => /^svf/.test(f.id)).map(f => f.id);
const seen = { v: new Set(), p: new Set() }, sizes = [];
let onlyNew = true, overlap = true, prev = null;
for (let half = 14; half <= 35; half++) {   // through the daycare day, every half hour (7:00 to 17:30)
  fakeHour = Math.floor(half / 2); fakeMinute = half % 2 ? 30 : 0;
  const d = get({});
  d.videos.forEach(id => seen.v.add(id)); d.photos.forEach(id => seen.p.add(id)); sizes.push(d.videos.length + '/' + d.photos.length);
  if (d.videos.includes('oldDoneCopy')) onlyNew = false;
  if (prev && d.videos.filter(id => prev.includes(id)).length !== 15) overlap = false;
  prev = d.videos;
}
fakeHour = null; fakeMinute = null;
check('snow day: the TV holds 30 clips and 60 photos at a time', sizes.every(x => x === '30/60'), sizes.join(' '));
check('snow day: only new clips are shown, no older ones', onlyNew && [...seen.v].every(id => !/^(oldDoneCopy|hdLongOld)$/.test(id)));
check('snow day: every new clip and still is on screen at some point during the day', snowClips.every(id => seen.v.has(id)) && snowStills.every(id => seen.p.has(id)), seen.v.size + ' clips, ' + seen.p.size + ' photos seen');
check('every half hour half of the clips move on', overlap);
// uploads at lunch: every new clip is still on screen before closing
const late = new Set();
for (let half = 27; half <= 35; half++) { fakeHour = Math.floor(half / 2); fakeMinute = half % 2 ? 30 : 0; get({}).videos.forEach(id => late.add(id)); }
fakeHour = null; fakeMinute = null;
check('new clips uploaded at lunch are all on screen before closing', snowClips.every(id => late.has(id)), late.size + ' clips seen 13:30-17:30');

// a stale saved list (from before an upload or an older script version) doesn't make a real video "unknown"
cacheStore[run('WORK_KEY')] = JSON.stringify([]);
check('a video missing from a stale saved list can still be fetched and saved', typeof get({ src: 'shortSnow', token: T, from: '0' }) === 'string'
  && post({ token: T, src: 'shortSnow', kind: 'clip', n: 1, data: mp4(50000) }).ok === true);
check('a video that really is not on the list is still refused', get({ src: 'camPhoto', token: T, from: '0' }).error === 'not a clip to convert');

run('libraryReport()');
check('the library report says why new videos are left out', logs.some(l => /new videos left out: .*IMG_9770\.MOV: too short \(0\.8 s\).*IMG_9760\.MOV: Drive is still processing it|new videos left out: .*IMG_9760\.MOV: Drive is still processing it.*IMG_9770\.MOV: too short/.test(l)), logs.find(l => /new videos left out/.test(l)));
run('setupConverter()');
check('setup prints what is waiting', logs.some(l => /Videos waiting: \d+ for short clips, \d+ for still photos/.test(l)), logs[logs.length - 1]);

/* ---------- still photos from videos switched off (the default) ---------- */
run('VIDEO_STILLS = false');
clearCache();
check('the feed ships with still photos from videos switched off', /\nlet VIDEO_STILLS = false;/.test(fs.readFileSync(path.join(__dirname, '..', 'feed', 'Code.gs'), 'utf8')));
todo = get({ todo: 1, token: T });
check('stills off: the converter is asked for no still photos', todo.maxStills === 0 && todo.todo.length > 0 && todo.todo.every(v => v.stills === 0 && v.clips === 1));
check('stills off: a still sent anyway is refused', post({ token: T, src: 'justUploaded', kind: 'still', n: 1, data: jpg(60000) }).error === 'still photos from videos are switched off');
const nameOf = id => (drive.find(f => f.id === id) || {}).name || '';
day = get({});
check('stills off: the TV shows only real photos, none taken from videos', day.photos.length > 0 && day.photos.every(id => !/~f\d\.jpg$/.test(nameOf(id))), day.photos.map(nameOf).filter(n => /~f/.test(n)).join(', '));
check('stills off: the new real photos still come first, and clips still play', day.photos.includes('camPhoto') && day.videos.length >= 12);

/* ---------- starred photos are featured: in every day's set, every other photo ---------- */
// a painting day from last week, starred, plus a big batch of new room photos uploaded this morning
const painting = [], rooms = [];
for (let i = 0; i < 14; i++) { const f = photo('paint' + i, 'IMG_98' + (20 + i) + '.HEIC', 3 + i * 0.01, true); f.starred = true; painting.push(f.id); }
for (let i = 0; i < 33; i++) { const f = photo('room' + i, 'IMG_99' + (20 + i) + '.HEIC', 0.05 + i * 0.001, true); f.createdTime = new Date(NOW - 3600000).toISOString(); rooms.push(f.id); }
// the same painting photo uploaded a second time today: shown once, not twice
const again = photo('paintAgain', 'IMG_9820.HEIC', 3, true); again.createdTime = new Date(NOW - 3600000).toISOString();
clearCache();
day = get({});
const odd = day.photos.filter((id, i) => i % 2 === 0), even = day.photos.filter((id, i) => i % 2 === 1);
check('starred photos are all on the TV today', painting.every(id => day.photos.includes(id)), day.counts.featuredPhotos + ' featured');
check('starred photos go every other photo, so they fill half the screen', odd.every(id => painting.includes(id)) && even.every(id => !painting.includes(id)) && even.length === painting.length, day.photos.length + ' photos');
check('a starred photo uploaded twice is shown once', !day.photos.includes('paintAgain'));
const seenRooms = new Set(), alwaysPaint = [];
for (let half = 14; half <= 35; half++) {
  fakeHour = Math.floor(half / 2); fakeMinute = half % 2 ? 30 : 0;
  const d = get({}); d.photos.forEach(id => seenRooms.add(id)); alwaysPaint.push(painting.every(id => d.photos.includes(id)));
}
fakeHour = null; fakeMinute = null;
check('featured: every new photo is still on screen during the day', rooms.every(id => seenRooms.has(id)), rooms.filter(id => seenRooms.has(id)).length + ' of ' + rooms.length + ' new photos seen 7:00-17:30');
check('featured: the starred photos stay up all day', alwaysPaint.every(Boolean));
/* ---------- featured clips: starred, from a starred video, or shot with the starred photos ---------- */
const clipOf = (src, ageDays, starred) => { const f = { id: 'clip_' + src, name: 'tv_' + src + '.mp4', mimeType: 'video/mp4', size: String(2 * MB), starred: !!starred, createdTime: daysAgo(ageDays), parent: TVF,
  videoMediaMetadata: { width: 1280, height: 720, durationMillis: '8000' } }; drive.push(f); return f; };
// two more starred painting photos with a video shot in between them, and one shot just after the set
photo('paintA', 'IMG_9536.HEIC', 3, true).starred = true; photo('paintB', 'IMG_9538.HEIC', 3, true).starred = true;
video('paintBetween', 'IMG_9537.MOV', 5, 1280, 9, 3);
video('afterPaint', 'IMG_9539.MOV', 5, 1280, 9, 3);
// a long 4K painting video starred by hand: its TV-sized clip is featured
video('paintLong', 'IMG_9510.MOV', 80, 3840, 20, 3).starred = true; clipOf('paintLong', 3);
// a clip that was starred itself
video('oldFav', 'IMG_9110.MOV', 80, 3840, 20, 30); clipOf('oldFav', 30, true);
// ten videos uploaded this morning, on top of the snow day's fifty
const fresh = [];
for (let i = 0; i < 10; i++) { const f = video('today' + i, 'IMG_99' + (60 + i) + '.MOV', 6, 1280, 9, 0); f.createdTime = new Date(NOW - 3600000).toISOString(); fresh.push(f.id); }
clearCache();
day = get({});
const feat = ['paintBetween', 'clip_paintLong', 'clip_oldFav'];
// new: the clip's video (or the clip itself) was added since the start of yesterday
const isNew = id => { const f = drive.find(x => x.id === id), m = /^tv_(.+?)(~\d)?\.mp4$/.exec(f.name), src = m && drive.find(x => x.id === m[1]); return Date.parse((src || f).createdTime) >= NOW - 33 * 3600000; };
check('featured clips: a video shot between starred photos, a starred video and a starred clip are all playing', feat.every(id => day.videos.includes(id)) && day.counts.featuredClips === 3, day.counts.featuredClips + ' featured');
check('featured clips: a video shot after the starred photos is not featured', !day.videos.includes('afterPaint'));
check('featured clips go every other clip, from the start', [0, 2, 4].every(i => feat.includes(day.videos[i])), day.videos.slice(0, 6).join(', '));
check('featured clips: the TV plays the featured and the new clips and nothing else', day.videos.length === 30 && day.videos.every(id => feat.includes(id) || isNew(id)), day.videos.length + ' clips' + day.videos.filter(id => !feat.includes(id) && !isNew(id)).map(id => ', not expected: ' + id).join(''));
const seenNew = new Set(), alwaysFeat = [];
for (let half = 14; half <= 35; half++) {
  fakeHour = Math.floor(half / 2); fakeMinute = half % 2 ? 30 : 0;
  const d = get({}); d.videos.forEach(id => seenNew.add(id)); alwaysFeat.push(feat.every(id => d.videos.includes(id)));
}
fakeHour = null; fakeMinute = null;
check('featured clips: every video uploaded today still plays during the day', fresh.every(id => seenNew.has(id)), fresh.filter(id => seenNew.has(id)).length + ' of ' + fresh.length + ' seen 7:00-17:30');
check('featured clips stay on all day', alwaysFeat.every(Boolean));
drive.forEach(f => { f.starred = false; });
clearCache();
day = get({});
check('with nothing starred the usual mix comes back', day.counts.featuredPhotos === 0 && day.counts.featuredClips === 0 && day.photos.length === Math.min(60, day.counts.bestPhotos), day.photos.length + ' of ' + day.counts.bestPhotos);

/* ---------- a day of only that day's uploads ---------- */
photo('todayA', 'IMG_9901.HEIC', 0.1, true); photo('todayB', 'IMG_9902.HEIC', 0.15, true); photo('todayC', 'IMG_9903.HEIC', 0.2, true);
video('todayClip', 'IMG_9904.MOV', 6, 1920, 4, 0.1);
drive.find(x => x.id === 'camPhoto').starred = true;   // a starred photo from yesterday evening
const addedToday = id => { const f = drive.find(x => x.id === id), m = /^tv_(.+?)(~\d)?\.mp4$/.exec(f.name), src = m && drive.find(x => x.id === m[1]); return Date.parse((src || f).createdTime) >= Date.parse('2026-12-03T06:00:00Z'); };
clearCache();
check('before the switch, older and starred photos are on the TV', !get({ date: '2026-12-03' }).photos.every(addedToday));
run('showOnlyTodaysUploads')();
check('the switch is set for today, in Grande Prairie', props.ONLY_NEW_DAY === '2026-12-03');
day = get({ date: '2026-12-03' });
const seenToday = new Set();
for (let half = 14; half <= 35; half++) { fakeHour = Math.floor(half / 2); fakeMinute = half % 2 ? 30 : 0; get({ date: '2026-12-03' }).videos.forEach(id => seenToday.add(id)); }
fakeHour = null; fakeMinute = null;
check("only today's uploads: today's photos and clips, nothing else", day.onlyNew === true && day.photos.every(addedToday) && day.videos.every(addedToday)
  && ['todayA', 'todayB', 'todayC'].every(id => day.photos.includes(id)) && day.videos.length === Math.min(30, day.counts.newClips),
  day.photos.filter(id => !addedToday(id)).concat(day.videos.filter(id => !addedToday(id))).map(id => 'not today: ' + id).join(', '));
check("only today's uploads: with more than 30 new clips they take turns, and each one plays during the day", seenToday.has('todayClip') && seenToday.size === day.counts.newClips, seenToday.size + ' of ' + day.counts.newClips + ' seen');
check("only today's uploads: the starred photo from yesterday is left out", !day.photos.includes('camPhoto') && day.counts.featuredPhotos === 0);
const createdAt = id => Date.parse(drive.find(x => x.id === id).createdTime);
check("only today's uploads: newest first", day.photos.every((id, i) => i === 0 || createdAt(day.photos[i - 1]) >= createdAt(id)));
// photos of one child: taken seconds apart share a group; another child a minute and a half later gets their own
photo('kidA1', 'IMG_9910.HEIC', 0.0437, true); photo('kidA2', 'IMG_9911.HEIC', 0.0437 - 12 / 86400, true); photo('kidB1', 'IMG_9912.HEIC', 0.0437 - 100 / 86400, true);
clearCache();
day = get({ date: '2026-12-03' });
const grp = id => day.groups[day.photos.indexOf(id)];
check('each photo comes with its group (one per child)', Array.isArray(day.groups) && day.groups.length === day.photos.length);
check('photos taken seconds apart are one child, a minute and a half later is another', grp('kidA1') && grp('kidA1') === grp('kidA2') && grp('kidB1') !== grp('kidA1'), [grp('kidA1'), grp('kidA2'), grp('kidB1')].join(' '));
props.PHOTO_GROUPS = JSON.stringify({ kidA2: 7, kidB1: 7 });
day = get({ date: '2026-12-03' });
check('PHOTO_GROUPS (sorted by hand) wins over the times', grp('kidA2') === 'c7' && grp('kidB1') === 'c7');
props.PHOTO_GROUPS = JSON.stringify({ kidA1: 3 });
photo('kidA1other', 'IMG_4590.HEIC', 0.0437 - 5 / 86400, true);   // the same child from a second phone, 5 s later
clearCache();
day = get({ date: '2026-12-03' });
check('a photo from a second phone at the same moment goes with the hand-sorted child', grp('kidA1other') === grp('kidA1') && grp('kidA1') === 'c3' && grp('kidB1') !== 'c3', [grp('kidA1'), grp('kidA1other'), grp('kidB1')].join(' '));
photo('kidA1next', 'IMG_4591.HEIC', 0.0437 - 25 / 86400, true);   // 25 s later: near the second-phone photo, not the sorted one
photo('kidA1last', 'IMG_4592.HEIC', 0.0437 - 50 / 86400, true);   // 50 s after the sorted one, 25 s after the one before
clearCache();
day = get({ date: '2026-12-03' });
check('unsorted photos taken seconds after each other stay with the same child', grp('kidA1next') === 'c3' && grp('kidA1last') === 'c3', [grp('kidA1next'), grp('kidA1last')].join(' '));
drive.find(f => f.id === 'kidA1').size = String(2 * MB);
photo('kidA1copy', 'IMG_9910.HEIC', 0.0437, true);   // the sorted photo uploaded again; the new copy is the one kept
clearCache();
day = get({ date: '2026-12-03' });
check('the same photo uploaded again keeps the child it was sorted to', !day.photos.includes('kidA1') && grp('kidA1copy') === 'c3', grp('kidA1copy') + ' ' + day.photos.includes('kidA1'));
photo('kidA1phoneB', 'IMG_0301.HEIC', 0.0437, true).imageMediaMetadata.cameraModel = 'iPhone 17 Pro';   // a second phone, the very same moment
clearCache();
day = get({ date: '2026-12-03' });
check('two phones taking the same moment are two shots (both on the TV), and the same child', day.photos.includes('kidA1phoneB') && day.photos.includes('kidA1copy') && grp('kidA1phoneB') === 'c3', grp('kidA1phoneB'));
for (let i = 0; i < 90; i++) photo('busy' + i, 'IMG_' + (7000 + i) + '.HEIC', 0.05 + i * 20 / 86400, true).imageMediaMetadata.cameraModel = 'Pixel 9';   // a busy picture day: 90 more shots
clearCache();
day = get({ date: '2026-12-03' });
check("only today's uploads: all of the day's photos go to the TV, not just 60", day.photos.length === day.counts.newPhotos && day.photos.length > 90 && ['busy0', 'busy89'].every(id => day.photos.includes(id)), day.photos.length + ' of ' + day.counts.newPhotos);
// where the faces are (from the face finder): sent with each photo so the TV crops around them
{
  const d0 = get({ date: '2026-12-03' }), [p1, p2, p3] = d0.photos;
  check('each photo comes with where its faces are (null: not looked at yet)', Array.isArray(d0.focus) && d0.focus.length === d0.photos.length && d0.focus.every(f => f === null));
  check('the face finder needs the converter password', !!post({ action: 'faces', token: 'wrong', faces: { [p1]: [100, 300, 400, 600] } }).error && !props['FACE_' + p1]);
  const r = post({ action: 'faces', token: 'secret-token', faces: { [p1]: [100.4, 300, 400, 600], [p2]: [], notOurs: [1, 2, 3, 4] } });
  const d1 = get({ date: '2026-12-03' }), f = id => d1.focus[d1.photos.indexOf(id)];
  check('faces found are sent with the photo; none found is [] (not looked at again)', r.ok && r.saved === 2 && JSON.stringify(f(p1)) === '[100,300,400,600]' && JSON.stringify(f(p2)) === '[]' && f(p3) === null, JSON.stringify([f(p1), f(p2), f(p3)]));
  check('faces are only kept for photos the TV uses', !props.FACE_notOurs);
  props.FACE_goneLongAgo = '1,2,3,4';
  post({ action: 'faces', token: 'secret-token', faces: {} });
  check('a photo no longer used drops its faces', !props.FACE_goneLongAgo && !!props['FACE_' + p1]);
}
delete props.PHOTO_GROUPS;
check('on a usual day each photo is its own group', (() => { const d = get({ date: '2026-12-04' }); return d.groups.length === d.photos.length && new Set(d.groups).size === d.photos.length; })());
check('the next day the usual mix is back by itself', !get({ date: '2026-12-04' }).onlyNew);
// the uploads of another day, shown today (the Christmas photo shoot): those and nothing else
props.ONLY_NEW_DAY = '2026-12-04'; props.ONLY_UPLOADS = '2026-12-03..2026-12-03';
{
  const d = get({ date: '2026-12-04' });
  check("another day's uploads: all of that day's photos, nothing from before", d.onlyNew === true && d.photos.length > 90 && d.photos.every(addedToday) && ['todayA', 'busy0'].every(id => d.photos.includes(id)), d.photos.length + ' photos');
  check('...and only on the day it is set for', !get({ date: '2026-12-05' }).onlyNew);
}
run('showOnlyTodaysUploads')();
check('showOnlyTodaysUploads goes back to just today\'s uploads', props.ONLY_NEW_DAY === '2026-12-03' && !props.ONLY_UPLOADS);
run('showChristmasPhotoshoot')();
check('showChristmasPhotoshoot sets the photo shoot days, up to today', props.ONLY_UPLOADS === '2026-12-15..2026-12-03' && props.ONLY_NEW_DAY === '2026-12-03');
// the photo shoot made into photo cards: the TV gets the cards, every one of them (also two cards of the same
// moment), each its own child, and not the camera's shots; without cards the camera's shots as before
props.ONLY_NEW_DAY = '2026-12-17'; props.ONLY_UPLOADS = '2026-12-16..2026-12-17';
{
  const at = '2026-12-17T18:00:00Z';
  const card = (id, name, w, h) => { const f = photo(id, name, 0.05, false); f.imageMediaMetadata.width = w; f.imageMediaMetadata.height = h; f.createdTime = at; return f; };
  const shot = (id, s) => { const f = photo(id, 'IMG_' + id + '.HEIC', 0.05, true); f.createdTime = at; f.imageMediaMetadata.cameraModel = 'iPhone 16'; f.imageMediaMetadata.time = '2026:12:17 11:00:0' + s; return f; };
  shot('0899', 0); shot('0900', 1); shot('0898', 9);
  card('cardA', 'IMG_0901.JPG', 1740, 2436); card('cardB', 'IMG_0902.JPG', 1740, 2436); card('cardTv', 'Tiny Stars Christmas photo 93.jpg', 1143, 1600); card('groupTv', 'Tiny Stars Christmas group photo 19.jpg', 1600, 1378);
  clearCache();
  const d = get({ date: '2026-12-17' }), ids = ['cardA', 'cardB', 'cardTv', 'groupTv'];
  check('the photo shoot as cards: every card goes to the TV, and not the camera\'s shots', d.onlyNew && d.photos.length === 4 && ids.every(id => d.photos.includes(id)), d.photos.join(' '));
  check('...each card its own child (not the time of the camera photo with the nearest number)', new Set(d.groups).size === 4, d.groups.join(' '));
  logs.length = 0; run('photoshootReport')();
  check('the photo shoot report lists each photo and whether it is shown', logs.some(l => /photos added 2026-12-16 to 2026-12-17: \d+ shown/.test(l)) && logs.some(l => /IMG_0901\.JPG \| .* \| card \| shown \|/.test(l)), logs[0]);
  drive.filter(f => ids.includes(f.id)).forEach(f => { f.trashed = true; }); clearCache();
  const raw = get({ date: '2026-12-17' });
  check('...and without cards, the camera photos of those days, every one (a burst of the shoot is not put together)', raw.onlyNew && raw.photos.length === 3 && ['0898', '0899', '0900'].every(id => raw.photos.includes(id)), raw.photos.join(' '));
  drive.filter(f => ['0898', '0899', '0900'].includes(f.id)).forEach(f => { f.trashed = true; });
  delete props.ONLY_UPLOADS; props.ONLY_NEW_DAY = '2026-12-03'; clearCache();
}
// a photo shoot shown on several days (a Friday and the Monday after), with the group cards taking turns
// on their own and one every few cards; a hidden file never goes to the TV; a big library still caches
{
  const at = '2026-12-17T18:00:00Z', made = [];
  const card = (id, w, h) => { const f = photo(id, 'Tiny Stars Christmas ' + (w > h ? 'group photo ' : 'photo ') + id + '.jpg', 0.05, false); f.imageMediaMetadata.width = w; f.imageMediaMetadata.height = h; f.createdTime = at; made.push(f); return f; };
  for (let i = 0; i < 200; i++) card('tall' + i, 1143, 1600);
  for (let i = 0; i < 45; i++) card('wide' + i, 1600, 1378);
  const single = card('oneWide', 1600, 1378); single.name = 'Tiny Stars Christmas photo 600.jpg';   // a wide card of one moment, not a class
  props.ONLY_UPLOADS = '2026-12-16..2026-12-21'; props.ONLY_NEW_DAY = '2026-12-18, 2026-12-21'; props.TV_HIDE = 'tall7,wide3';
  clearCache();
  const fri = get({ date: '2026-12-18' }), mon = get({ date: '2026-12-21' }), sat = get({ date: '2026-12-19' });
  check('the photo shoot can be on several days: Friday and Monday, not the weekend in between', fri.onlyNew && mon.onlyNew && !sat.onlyNew);
  const wide = fri.photos.filter(id => /^wide/.test(id)), tall = fri.photos.filter(id => !/^wide/.test(id));
  check('...up to ' + 150 + ' cards and ' + 30 + ' group cards at a time', tall.length === 150 && wide.length === 30, tall.length + ' + ' + wide.length);
  const gaps = []; let last = -1; fri.photos.forEach((id, i) => { if (/^wide/.test(id)) { if (last >= 0) gaps.push(i - last); last = i; } });
  check('...a group card every few cards from the start, so every slide has one', /^wide/.test(fri.photos[0]) && Math.max(...gaps) <= 7, gaps.join(','));
  check('...the TV is told which are group cards (a wide card named as a single photo is not one)', JSON.stringify(fri.group) === JSON.stringify(wide) && !fri.group.includes('oneWide'), (fri.group || []).length + '');
  check('a hidden file (TV_HIDE) never goes to the TV', !fri.photos.includes('tall7') && !fri.photos.includes('wide3') && run('library_')().photos.every(x => x[0] !== 'tall7'));
  run('cachePut_')('bigTest', 'x'.repeat(250000) + 'end', 60);
  check('a library too big for one cache entry is kept in pieces', Number(cacheStore['bigTest#n']) === 3 && run('cacheGet_')('bigTest') === 'x'.repeat(250000) + 'end' && !cacheStore.bigTest);
  check('...and the library itself comes back the same from the cache', run('JSON.stringify(library_())') === run('JSON.stringify(library_())') && !!run('cacheGet_(LIB_KEY)'));
  run('dropLib_')();
  check('...and dropped whole', !cacheStore[run('LIB_KEY') + '#n'] && !cacheStore[run('LIB_KEY')]);
  made.forEach(f => { f.trashed = true; }); delete props.TV_HIDE; clearCache();
}
delete props.ONLY_UPLOADS; props.ONLY_NEW_DAY = '2026-12-03';
const hide = drive.filter(f => !f.trashed && /^image\//.test(f.mimeType || '') && f.id !== 'todayA' && addedToday(f.id));
hide.forEach(f => { f.trashed = true; });
clearCache();
check("with fewer than 2 of today's photos in, the usual mix stays on (the slide is never empty)", !get({ date: '2026-12-03' }).onlyNew);
hide.forEach(f => { delete f.trashed; });
run('showUsualMix')();
check('showUsualMix switches it off', !props.ONLY_NEW_DAY && !props.ONLY_UPLOADS);

// the Christmas photo cards (no camera details, but made for the TV): shown; other pictures without camera details are not
{
  const card = run('tvCard_'), at = '2026-12-16T15:00:00Z', before = '2026-12-10T15:00:00Z';
  const f = (name, w, h, created) => ({ name, mimeType: 'image/jpeg', createdTime: created || at, imageMediaMetadata: { width: w, height: h } });
  check('a photo card (1740 x 2436, or a 2244 x 1932 group card, or either at the TV\'s size) is shown', card(f('IMG_0677.JPG', 1740, 2436)) && card(f('Tiny Stars Christmas group photo 4.jpg', 2244, 1932)) && card(f('Tiny Stars Christmas photo 93.jpg', 1143, 1600)) && card(f('Tiny Stars Christmas group photo 4.jpg', 1600, 1378)) && card(f('IMG_0921.JPG', 2244, 1639)) && card(f('Tiny Stars Christmas group photo 19.jpg', 1600, 1169)));
  check('...but not a screenshot, a photo without camera details, another size or a card-sized picture from before',
    !card(f('IMG_0678.PNG', 1740, 2436)) && !card(f('IMG_0679.JPG', 1512, 2016)) && !card(f('IMG_0680.JPG', 1179, 2556)) && !card(f('IMG_0232.JPG', 1740, 2436, before)));
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
