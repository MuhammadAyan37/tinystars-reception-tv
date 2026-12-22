/**
 * Tiny Stars reception TV: daily photo, video and food-photo feed.
 *
 * Runs as marketing@tinystars.ca. The Drive folder stays private; the TV only
 * receives today's picks, one file at a time.
 *
 * Deploy: Deploy > New deployment > Web app
 *         Execute as: Me    Who has access: Anyone
 * Food photos: Project Settings > Script Properties > UNSPLASH_ACCESS_KEY
 * TV-sized clips and stills: a nightly GitHub workflow (tools/convert_clips.py) turns videos
 *   the TV can't play (4K, or long) into short 720p clips, and saves a few sharp still photos
 *   from each new video. They go in the subfolder "TV clips (made automatically)". It signs in
 *   with the CONVERTER_TOKEN script property; run setupConverter() once to create it.
 * Children of the day: the class lists and profile photos come from Lillio and are kept in
 *   the private Drive folder "TV · Children of the day (from Lillio)" (not inside All tinystars).
 *   The TV only ever receives today's 3 children: first name, room and a small photo.
 * Birthdays: the same list keeps each child's birthday as month and day only (no year, no age).
 *   On a birthday the TV gets that child's first name, room and photo, nothing more.
 */
const FOLDER_ID = '1TfKd5wzDB3Y629k69js-R-uzA4BfX12x'; // Drive folder "All tinystars"
const TV_FOLDER = 'TV clips (made automatically)';       // inside it, made by the converter
const PHOTOS_PER_DAY = 60;  // the TV shows a new handful each time the slide comes round
const SHORT_VIDEO_MB = 12;  // "short clips": videos up to this size can be shown
const MAX_VIDEO_PX = 1920;  // 1080p at most: 4K clips are too heavy for the Fire TV Stick and lag
const MAX_SOURCE_MB = 500;  // videos up to this size get TV-sized clips (about 3 minutes of iPhone 4K)
const CHUNK_MB = 16;        // big videos are handed to the converter in pieces of this size
const WHOLE_MB = 25;        // the old converter took a video in one piece; that only works up to this size
const MAX_CLIPS = 3;        // a long video gives up to this many short clips,
const MAX_STILLS = 2;       // and a new video up to this many still photos (when VIDEO_STILLS is on)
// Still photos taken out of videos: off. Frames from videos are not composed like photos (backs of
// heads, boots, people cut off), and on a day with many videos they pushed the real photos off the TV.
// Set to true to bring them back; the stills already made stay in the clips folder either way.
let VIDEO_STILLS = false;
const STILLS_DAYS = 7;      // "new" for still photos: added to the folder in the last week
const CLIPS_PER_DAY = 12;   // the TV plays these back to back as a montage (at least this many a day)
const CLIPS_AT_ONCE = 30;   // with more new clips than this, they take turns through the day (see today_)
const FEATURED_AT_ONCE = 30; // starred photos are always on the TV, every other photo (up to this many at a time)
const FEATURED_CLIPS = 15;   // ...and starred clips, every other clip (up to this many at a time)
const TZ = 'America/Regina';
const MIN_CLIP_SECS = 1;    // shorter videos are not shown as clips (accidental taps)
const MIN_STILL_SECS = 1;   // ...but a new one of at least this long still gives a still photo (if VIDEO_STILLS)
const GROUP_GAP_SECS = 30;   // on a day of only that day's uploads, photos taken less than this far apart count as one child (see groups_)
const ONLY_TODAY_PHOTOS = 150;   // on a day of only that day's uploads, the TV gets all of them (up to this many)
// The staff Christmas party (see today_): on these days the TV shows only the photo cards and clips named
// "Tiny Stars staff party ..." in the folder (certificates, Secret Santa, the group photos, moments from the
// party videos), and none of the children's photos. The day after "to", the usual mix comes back by itself.
// The hosts on the mic (the cards "featured IMG_1876" to "featured IMG_1879") and the speech clips are featured: they
// load first, and the TV shows them more often than the others (see renderCards and setVideoCard in index.html).
// The host's solo cards ("featured IMG_2085", "featured IMG_2086") are not: she was on screen too much.
const STAFF_SHOW = { from: '2026-12-22', to: '2026-12-24', name: /^Tiny Stars staff party /i, feature: /featured IMG_187\d|IMG_(1868|1875|1889) clip/i };
const GROUP_CARDS_AT_ONCE = 30;  // ...and on a photo-card day, up to this many group cards besides (one goes on every slide)
const MAX_AGE_DAYS = 90;   // photos and clips taken longer ago than this are left out
// Holiday photos and clips are shown until a few days after the holiday, then left out until next year.
// Add a line to do the same for another event (dates are month-day; showUntil is when they drop off).
const SEASONS = [
  { name: 'Halloween', from: '10-20', to: '11-01', showUntil: '11-07' },
];
const KIDS_FOLDER = 'TV · Children of the day (from Lillio)';
const KIDS_PER_DAY = 3;     // everyone gets a turn before anyone is picked twice

function doGet(e) {
  const p = (e && e.parameter) || {};
  try {
    if (p.todo) return out_(todo_(p.token));
    if (p.src) return ContentService.createTextOutput(source_(p.src, p.token, p.from));
    if (p.photo) return out_(photo_(p.photo));
    if (p.video && p.raw) return ContentService.createTextOutput(video_(p.video).data);   // plain base64, cheaper for the TV to decode
    if (p.video) return out_(video_(p.video));
    if (p.food) return out_(food_(p.food));
    if (p.kids) return out_(kids_(p.date));
    if (p.bdays) return out_(bdays_(p.from, p.to));
    return out_(today_(p.date));
  } catch (err) {
    return out_({ error: String((err && err.message) || err) });
  }
}

// The converter sends each finished TV-sized clip here, and the face finder where the faces are.
function doPost(e) {
  try {
    const body = JSON.parse(e.postData.contents);
    return out_(body.action === 'faces' ? saveFaces_(body) : saveClip_(body));
  } catch (err) {
    return out_({ error: String((err && err.message) || err) });
  }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

const hash_ = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const isPhoto_ = f => /^image\//.test(f.mimeType) || /\.(heic|heif|jpe?g|png|webp)$/i.test(f.name);
const isVideo_ = f => /^video\//.test(f.mimeType) || /\.(mov|mp4|m4v)$/i.test(f.name);
// Only real camera photos: a screenshot, a saved graphic or a downloaded picture has no camera
// details, so it's never shown (an emailed or texted screenshot in the folder must not reach the TV).
const cameraShot_ = f => { const m = f.imageMediaMetadata || {}; return !!(m.cameraMake || m.cameraModel) && !/screen ?shot/i.test(f.name || ''); };
// The photo cards made for Tiny Stars (a photo on a Christmas card: 1740 x 2436, or 2244 x 1932 for a
// group photo, 2244 x 1639 for a wider one; or the same card at the size the TV gets, 1143 x 1600,
// 1600 x 1378 or 1600 x 1169) have no camera details, but they are made for the TV: JPEGs in exactly
// those sizes, added from CARDS_SINCE on, are shown too (whole, never cropped: see the moments slide).
// Screenshots and other pictures without camera details still never show.
const CARDS_SINCE = '2026-12-16';
const CARD_SIZES = ['1740x2436', '2244x1932', '2244x1639', '1143x1600', '1600x1378', '1600x1169'];
// a group card: a wide card (a class with its educators), unless it is named as a single photo ("Tiny Stars Christmas photo 600.jpg")
const groupCard_ = f => { const m = f.imageMediaMetadata || {}; return Number(m.width || 0) > Number(m.height || 0) && !/^Tiny Stars Christmas photo /i.test(f.name || ''); };
const tvCard_ = f => {
  const m = f.imageMediaMetadata || {};
  return /\.jpe?g$/i.test(f.name || '') && CARD_SIZES.indexOf(Number(m.width || 0) + 'x' + Number(m.height || 0)) >= 0
    && created_(f) >= Math.floor(Date.parse(CARDS_SINCE + 'T06:00:00Z') / 1000);   // midnight in Grande Prairie
};
// and no screen recordings
const screenRec_ = f => /rpreplay|screen ?record/i.test(f.name || '');
const vm_ = f => f.videoMediaMetadata || {};
const created_ = f => Math.floor(Date.parse(f.createdTime || '') / 1000) || 0;   // when it was added to Drive
const px_ = f => Math.max(Number(vm_(f).width || 0), Number(vm_(f).height || 0));
const mb_ = f => Number(f.size || 0) / 1048576;
const secs_ = f => Number(vm_(f).durationMillis || 0) / 1000;
// What the converter makes is named after the video it came from:
//   tv_<video id>.mp4       the first short clip
//   tv_<video id>~2.mp4     a further clip from a long video (~2, ~3)
//   tv_<video id>~f1.jpg    a still photo (~f1, ~f2)
// Returns { src, still, n } for such a file, or null.
const tvOf_ = f => {
  const m = f.tvCopy && /^tv_([A-Za-z0-9_-]+?)(?:~(f?)(\d))?\.(mp4|jpg)$/.exec(f.name || '');
  return m ? { src: m[1], still: m[4] === 'jpg', n: +(m[3] || 1) } : null;
};
const tvName_ = (src, still, n) => 'tv_' + src + (still ? '~f' + n + '.jpg' : n > 1 ? '~' + n + '.mp4' : '.mp4');
const LIB_KEY = 'lib20', WORK_KEY = 'work2';

// The library can be bigger than one cache entry (100 KB) once a photo shoot keeps every photo: it is
// kept in pieces then. dropLib_ empties it, so the next request reads the folder again.
function cacheGet_(key) {
  const c = CacheService.getScriptCache(), n = Number(c.get(key + '#n') || 0);
  if (!n) return c.get(key);
  const keys = []; for (let i = 0; i < n; i++) keys.push(key + '#' + i);
  const got = c.getAll(keys); let s = '';
  for (const k of keys) { if (got[k] === null || got[k] === undefined) return null; s += got[k]; }
  return s;
}
function cachePut_(key, s, secs) {
  const c = CacheService.getScriptCache();
  if (s.length < 95000) { c.remove(key + '#n'); c.put(key, s, secs); return; }
  const o = {}; let n = 0;
  for (let i = 0; i < s.length && n < 40; i += 90000) o[key + '#' + n++] = s.slice(i, i + 90000);
  if (n * 90000 < s.length) return;   // too big even in pieces: read the folder each time
  o[key + '#n'] = String(n); c.remove(key); c.putAll(o, secs);
}
function dropLib_() { CacheService.getScriptCache().removeAll([LIB_KEY, LIB_KEY + '#n']); }

// Every file in the folder and its subfolders, with camera details. Files in the
// TV clips folder are marked tvCopy.
function allFiles_() {
  const auth = { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  const fields = 'nextPageToken,files(id,name,mimeType,size,starred,createdTime,imageMediaMetadata(time,width,height,cameraMake,cameraModel),videoMediaMetadata(durationMillis,width,height))';
  const all = [], folders = [[FOLDER_ID, false]];
  while (folders.length) {
    const [parent, tv] = folders.shift();
    let page = '';
    do {
      const q = encodeURIComponent("'" + parent + "' in parents and trashed = false");
      const r = JSON.parse(UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files?pageSize=1000&q=' + q + '&fields=' + encodeURIComponent(fields) + (page ? '&pageToken=' + page : ''), auth).getContentText());
      (r.files || []).forEach(f => {
        if (f.mimeType === 'application/vnd.google-apps.folder') folders.push([f.id, tv || f.name === TV_FOLDER]);
        else { f.tvCopy = tv; all.push(f); }
      });
      page = r.nextPageToken || '';
    } while (page);
  }
  return all;
}

// When each photo or clip was taken. Photos carry the camera's time. Videos don't, but phone files
// are numbered in order (IMG_9640.MOV comes between IMG_9639 and IMG_9641), so a clip gets the
// time of the photo with the nearest number; a TV-sized copy uses its original's. Otherwise the
// upload time. Returns { fileId: milliseconds or null }.
function takenTimes_(all) {
  const exif = f => { const t = f.imageMediaMetadata && f.imageMediaMetadata.time; const d = t ? Date.parse(t.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T')) : NaN; return isNaN(d) ? null : d; };
  const num = f => { const m = /IMG_(\d{3,})/i.exec(f.name || ''); return m ? +m[1] : null; };
  const byId = {}; all.forEach(f => { byId[f.id] = f; });
  const ref = all.map(f => [num(f), exif(f)]).filter(x => x[0] !== null && x[1] !== null).sort((a, b) => a[0] - b[0]);
  const near = n => {
    let lo = 0, hi = ref.length - 1, best = null;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (!best || Math.abs(ref[mid][0] - n) < Math.abs(best[0] - n)) best = ref[mid]; if (ref[mid][0] < n) lo = mid + 1; else hi = mid - 1; }
    return best && Math.abs(best[0] - n) <= 300 ? best[1] : null;
  };
  const of = f => { if (tvCard_(f)) return null;   // a card: no time of its own (so each card is its own child on the TV)
    const e = exif(f); if (e !== null) return e; const n = num(f), g = n !== null ? near(n) : null; return g !== null ? g : (Date.parse(f.createdTime || '') || null); };
  const out = {};
  all.forEach(f => { const m = tvOf_(f); out[f.id] = of(m && byId[m.src] ? byId[m.src] : f); });
  return out;
}

// Still worth showing: taken in the last MAX_AGE_DAYS, and not holiday photos whose holiday is over.
function current_(t) {
  if (t === null || t === undefined) return true;
  const now = Date.now();
  if (t < now - MAX_AGE_DAYS * 86400000) return false;
  const md = Utilities.formatDate(new Date(t), TZ, 'MM-dd'), y = +Utilities.formatDate(new Date(t), TZ, 'yyyy');
  return !SEASONS.some(z => md >= z.from && md <= z.to && now > Date.parse((z.showUntil < z.from ? y + 1 : y) + '-' + z.showUntil + 'T23:59:59-06:00'));
}

// The best photos and videos in the folder (and its subfolders), cached for 20 minutes.
// New uploads are picked up automatically, and shown first the next day (see today_). "Best" means:
//  - photos taken a few seconds apart with the same camera count as one shot (bursts, retakes, the
//    same photo uploaded twice; at most 10 seconds), but two phones at the same moment are two shots,
//    and only the best of each is used: a starred photo first, otherwise the
//    sharpest-looking one (largest file, since blurry photos compress smaller);
//  - only real camera photos: screenshots, saved graphics and downloaded pictures (no camera
//    details), small images, screen recordings and clips under MIN_CLIP_SECS are skipped;
//  - 4K and long videos are never sent to the TV (too heavy for the Fire TV Stick); the short
//    720p clips made from them (TV clips folder) are used instead, and the still photos made
//    from videos are shown with the other photos. Delete a video and its clips and stills go too;
//  - starred photos and videos are always included. Star a file in Drive to feature it (see today_).
//    A clip is featured when it is starred, when the video it was made from is starred, or when
//    that video was shot in the middle of a starred set of photos (IMG_9836.MOV between the
//    starred IMG_9835 and IMG_9837), so starring the photos of an activity brings its videos along;
//  - anything taken more than MAX_AGE_DAYS ago is left out, and holiday photos (SEASONS, like
//    Halloween) drop off a few days after the holiday.
function library_() {
  const hit = cacheGet_(LIB_KEY);
  if (hit) return JSON.parse(hit);
  // files never shown (script property TV_HIDE: file ids, comma-separated): a child whose photos must not
  // be on the TV, or a second copy of a card
  const props = PropertiesService.getScriptProperties(), hidden = {};
  String(props.getProperty('TV_HIDE') || '').split(',').map(x => x.trim()).filter(Boolean).forEach(id => { hidden[id] = 1; });
  // the photo shoot being shown (ONLY_UPLOADS, see showChristmasPhotoshoot): every one of its photos is
  // kept, so none of them is put together with another as a burst (a child's ten photos are ten on the TV)
  const shoot = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(props.getProperty('ONLY_UPLOADS') || '');
  const whole = f => !!shoot && created_(f) >= dayNo_(shoot[1]) * 86400 + 6 * 3600 && created_(f) < (dayNo_(shoot[2]) + 1) * 86400 + 6 * 3600;
  const files = allFiles_().filter(f => !hidden[f.id]), taken = takenTimes_(files), here = {};
  files.forEach(f => { here[f.id] = f; });
  // a clip or still counts as added when its video was added, so new ones don't push real new photos aside
  const added = f => { const m = tvOf_(f); return m && here[m.src] ? created_(here[m.src]) : created_(f); };
  // a clip or still whose video has been deleted is left out as well
  const all = files.filter(f => { const m = tvOf_(f); return current_(taken[f.id]) && !(m && !here[m.src]); });
  // when the photo was taken (from the camera), or null if unknown
  const when = f => {
    const t = f.imageMediaMetadata && f.imageMediaMetadata.time;          // "2026:10:31 10:15:03"
    const d = t ? new Date(t.replace(/^(\d{4}):(\d{2}):(\d{2})/, '$1-$2-$3').replace(' ', 'T')) : null;
    return d && !isNaN(d) ? d.getTime() : null;
  };
  // which camera took it: two phones taking pictures at the same moment are two shots, not a burst
  const cam = f => { const m = f.imageMediaMetadata || {}; return (m.cameraMake || '') + ' ' + (m.cameraModel || ''); };
  const bestOf = (list, score) => {
    list.sort((a, b) => cam(a).localeCompare(cam(b)) || (when(a) || 0) - (when(b) || 0));
    const picks = [];
    let group = [];
    const flush = () => { if (group.length) { const best = group.sort((a, b) => score(b) - score(a))[0]; best.burst = group; picks.push(best); } group = []; };
    list.forEach(f => {
      // the same shot: a burst or retake, a few seconds after the last one and within 10 seconds of the first
      const prev = group[group.length - 1], first = group[0];
      const same = prev && !whole(f) && !whole(prev) && cam(f) === cam(prev) && when(f) !== null && when(prev) !== null && when(f) - when(prev) <= 3000 && when(f) - when(first) <= 10000;
      if (prev && !same) flush();
      group.push(f);
    });
    flush();
    list.forEach(f => { if (f.starred && picks.indexOf(f) < 0) picks.push(f); });
    return picks;
  };
  // a still made from one of our own videos has no camera details, but it is a real moment
  const stillOk = f => { const m = tvOf_(f); return !!(VIDEO_STILLS && m && m.still); };
  // the child a photo was sorted to by hand (PHOTO_GROUPS, see groups_), also when the one kept is
  // another copy of the same shot (the same photo uploaded again)
  let hand = {};
  try { hand = JSON.parse(PropertiesService.getScriptProperties().getProperty('PHOTO_GROUPS') || '{}') || {}; } catch (e) { hand = {}; }
  const handOf = f => { const m = (f.burst || [f]).find(x => hand[x.id] !== undefined); return m ? hand[m.id] : null; };
  const photos = bestOf(all.filter(f => isPhoto_(f) && (f.tvCopy ? stillOk(f) : (cameraShot_(f) || tvCard_(f)) && !(f.imageMediaMetadata && Math.max(f.imageMediaMetadata.width || 0, f.imageMediaMetadata.height || 0) < 1200))),
    f => (f.starred ? 1e12 : 0) + Number(f.size || 0)).map(f => [f.id, added(f), f.starred ? 1 : 0, taken[f.id] || 0, handOf(f), tvCard_(f) ? (groupCard_(f) ? 2 : 1) : 0, f.name || '']);
  // featured clips (see above): starred, from a starred video, or shot between two starred photos
  const imgNo = f => { const m = /IMG_(\d{3,})/i.exec(f.name || ''); return m ? +m[1] : null; };
  const starSet = all.filter(f => isPhoto_(f) && !f.tvCopy && f.starred && imgNo(f) !== null && taken[f.id]).map(f => [imgNo(f), taken[f.id]]).sort((a, b) => a[0] - b[0]);
  const inStarSet = n => n !== null && starSet.some((a, i) => { const b = starSet[i + 1]; return !!b && n > a[0] && n < b[0] && b[0] - a[0] <= 12 && Math.abs(b[1] - a[1]) <= 7200000; });
  const featuredClip = f => { const m = tvOf_(f), src = m && here[m.src] ? here[m.src] : f; return !!(f.starred || src.starred || inStarSet(imgNo(src))); };
  // videos: short clips the TV can play smoothly (1080p or smaller); featured ones come first
  const videos = all.filter(f => isVideo_(f) && !screenRec_(f) && Number(f.size || 0) <= SHORT_VIDEO_MB * 1048576
      && secs_(f) >= MIN_CLIP_SECS && px_(f) > 0 && px_(f) <= MAX_VIDEO_PX)
    .map(f => [f.id, f.name, Number(f.size || 0), featuredClip(f) ? 1 : 0, added(f)]);
  const res = {};
  all.filter(isVideo_).forEach(f => { const k = px_(f) || 'unknown'; res[k] = (res[k] || 0) + 1; });
  // a fixed shuffle, so each day mixes moments from different days and events
  photos.sort((a, b) => hash_(a[0]) - hash_(b[0]));
  videos.sort((a, b) => (b[3] - a[3]) || (hash_(a[0]) - hash_(b[0])));
  const lib = { photos, videos, total: all.length, videoSizes: res };
  cachePut_(LIB_KEY, JSON.stringify(lib), 1200);
  return lib;
}

function dayNo_(iso) {
  const d = iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const [y, m, dd] = d.split('-').map(Number);
  return Math.floor(Date.UTC(y, m - 1, dd) / 86400000);
}

// Today's picks: a new set of the best photos and short clips every day.
// New uploads come first, and when there are enough of them the TV shows only those (a day of
// snow videos is a snow day on the TV): anything added to the folder since the start of the day
// before (so photos added in the evening lead the next day), each video's first clip before the
// extra clips of long videos, newest first. The TV holds PHOTOS_PER_DAY photos and CLIPS_AT_ONCE
// clips at a time; when more are new than that, they take turns: every half hour half of the set
// moves on to the next ones (the TV checks every 20 minutes), so every new upload is on screen
// during the day. With only a few new ones, the daily rotation through the rest of the library fills
// the remaining spots (at least CLIPS_PER_DAY clips).
// Starred photos are featured: they are in the set every day and go every other photo, so they fill
// about half of what's on screen (a painting day stays up front). The other photos, new ones first,
// take turns beside them, as many at a time as there are starred ones (at least CLIPS_PER_DAY).
// Featured clips work the same way (starred, or shot with the starred photos: see library_): they
// are in the set every day, every other clip, up to FEATURED_CLIPS at a time, and the new uploads
// take the other spots, so the TV plays the featured clips and the newest ones and little else.
// Unstar them in Drive to go back to the usual mix.
function today_(date) {
  const lib = library_(), n = dayNo_(date);
  const since = (n - 1) * 86400 + 6 * 3600;            // the start of the day before, in Grande Prairie
  const now = new Date(), hour = Number(Utilities.formatDate(now, TZ, 'H')) || 0, min = Number(Utilities.formatDate(now, TZ, 'm')) || 0;
  const turn = hour * 2 + (min >= 30 ? 1 : 0);         // a new turn every half hour
  // among new clips, every video's first clip comes before the extra clips of long videos
  const extra = x => /~\d\.mp4$/.test(String(x[1] || '')) ? 1 : 0;
  // the staff party (STAFF_SHOW): its cards, every one of them, mixed, with a group card every few cards, and its clips
  const iso = Utilities.formatDate(new Date(n * 86400000), 'UTC', 'yyyy-MM-dd'), ss = STAFF_SHOW;
  if (ss && iso >= ss.from && iso <= ss.to) {
    const mine = lib.photos.filter(x => x[5] && ss.name.test(String(x[6] || '')));
    const clips = lib.videos.filter(x => ss.name.test(String(x[1] || ''))).map(x => x[0]);
    if (mine.length >= 2) {
      const feat = x => ss.feature && ss.feature.test(String(x[6] || x[1] || ''));
      const mix = list => list.slice().sort((a, b) => (feat(b) - feat(a)) || (hash_(a[0] + n) - hash_(b[0] + n))).map(x => x[0]);
      const wide = mix(mine.filter(x => x[5] === 2)), tall = mix(mine.filter(x => x[5] !== 2));
      const step = wide.length ? Math.max(1, Math.ceil(tall.length / wide.length)) : 0, photos = [];
      let w = 0;
      tall.forEach((id, i) => { if (step && i % step === 0 && w < wide.length) photos.push(wide[w++]); photos.push(id); });
      while (w < wide.length) photos.push(wide[w++]);
      const vids = lib.videos.filter(x => ss.name.test(String(x[1] || ''))).sort((a, b) => (feat(b) - feat(a)) || (hash_(a[0]) - hash_(b[0])));
      return { day: n, onlyNew: true, staff: true, photos, group: wide, groups: photos.slice(), focus: focus_(photos), videos: vids.slice(0, CLIPS_AT_ONCE).map(x => x[0]),
        feature: mine.filter(feat).map(x => x[0]), featureVideos: vids.filter(feat).map(x => x[0]),
        counts: { files: lib.total, bestPhotos: lib.photos.length, bestVideos: lib.videos.length, newPhotos: photos.length, newClips: clips.length, featuredPhotos: mine.filter(feat).length, featuredClips: vids.filter(feat).length, videoSizes: lib.videoSizes } };
    }
  }
  // a day of only that day's uploads (see showOnlyTodaysUploads): nothing else, no stars, no daily mix;
  // or of the uploads of other days (ONLY_UPLOADS "yyyy-MM-dd..yyyy-MM-dd": see showChristmasPhotoshoot)
  // ONLY_NEW_DAY can name several days, comma-separated ("2026-12-18,2026-12-21": a Friday and the Monday after)
  const props = PropertiesService.getScriptProperties(), only = String(props.getProperty('ONLY_NEW_DAY') || '').split(',').map(x => x.trim());
  if (only.some(d => /^\d{4}-\d{2}-\d{2}$/.test(d) && dayNo_(d) === n)) {
    const span = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(props.getProperty('ONLY_UPLOADS') || '');
    const start = (span ? dayNo_(span[1]) : n) * 86400 + 6 * 3600;                 // midnight in Grande Prairie
    const end = span ? (dayNo_(span[2]) + 1) * 86400 + 6 * 3600 : Infinity;      // and the midnight after the last day
    const turns = (ids, most) => { if (ids.length <= most) return ids; const s = (turn * Math.max(1, Math.floor(most / 2))) % ids.length; return ids.concat(ids).slice(s, s + most); };
    const inSpan = x => (x[1] || 0) >= start && (x[1] || 0) < end;
    // a photo shoot made into photo cards (see tvCard_): the cards, every one of them, mixed so one child's
    // cards don't come one after another; the camera's own shots (retakes, the same photo again) stay off.
    // The group cards take turns on their own (up to GROUP_CARDS_AT_ONCE at a time), one every few cards,
    // so the TV always has one for every slide.
    const cards = span ? lib.photos.filter(x => x[5] && inSpan(x)) : [];
    const mix = list => list.slice().sort((a, b) => hash_(a[0] + n) - hash_(b[0] + n)).map(x => x[0]);
    const ph = cards.length >= 2 ? mix(cards) : lib.photos.filter(inSpan).sort((a, b) => b[1] - a[1]).map(x => x[0]);
    const vi = lib.videos.filter(x => (x[4] || 0) >= start && (x[4] || 0) < end).sort((a, b) => (extra(a) - extra(b)) || (b[4] - a[4])).map(x => x[0]);
    let photos = turns(ph, ONLY_TODAY_PHOTOS);
    if (cards.length >= 2) {
      const wide = turns(mix(cards.filter(x => x[5] === 2)), GROUP_CARDS_AT_ONCE), tall = turns(mix(cards.filter(x => x[5] !== 2)), ONLY_TODAY_PHOTOS);
      const step = wide.length ? Math.max(1, Math.ceil(tall.length / wide.length)) : 0;
      photos = []; let w = 0;
      tall.forEach((id, i) => { if (step && i % step === 0 && w < wide.length) photos.push(wide[w++]); photos.push(id); });
      while (w < wide.length) photos.push(wide[w++]);
    }
    const isGroup = {}; cards.forEach(x => { if (x[5] === 2) isGroup[x[0]] = 1; });
    if (ph.length >= 2) return { day: n, onlyNew: true, photos, group: photos.filter(id => isGroup[id]), groups: groups_(photos, lib, true), focus: focus_(photos), videos: turns(vi, CLIPS_AT_ONCE),
      counts: { files: lib.total, bestPhotos: lib.photos.length, bestVideos: lib.videos.length, newPhotos: ph.length, newClips: vi.length, featuredPhotos: 0, featuredClips: 0, videoSizes: lib.videoSizes } };
  }
  const pick = (list, most, least, at) => {
    const fresh = list.filter(x => (x[at] || 0) >= since).sort((a, b) => (extra(a) - extra(b)) || (b[at] - a[at]));
    let out = fresh.map(x => x[0]);
    if (out.length > most) {                             // more new ones than fit: this half hour's turn
      const start = (turn * Math.max(1, Math.floor(most / 2))) % out.length;
      out = out.concat(out).slice(start, start + most);
    }
    const got = {};
    out.forEach(id => { got[id] = 1; });
    const k = Math.min(least, list.length);
    for (let i = 0; out.length < k && i < list.length; i++) {
      const id = list[(n * k + i) % list.length][0];
      if (!got[id]) { got[id] = 1; out.push(id); }
    }
    return { ids: out, fresh: fresh.length };
  };
  const star = lib.photos.filter(x => x[2]), plain = lib.photos.filter(x => !x[2]);
  let p;
  if (star.length) {
    const s = pick(star, FEATURED_AT_ONCE, FEATURED_AT_ONCE, 1), k = Math.max(s.ids.length, CLIPS_PER_DAY), o = pick(plain, k, k, 1), ids = [];
    for (let i = 0; i < Math.max(s.ids.length, o.ids.length); i++) { if (i < s.ids.length) ids.push(s.ids[i]); if (i < o.ids.length) ids.push(o.ids[i]); }
    p = { ids, fresh: s.fresh + o.fresh, featured: s.ids.length };
  } else p = pick(lib.photos, PHOTOS_PER_DAY, PHOTOS_PER_DAY, 1);
  const vstar = lib.videos.filter(x => x[3]), vplain = lib.videos.filter(x => !x[3]);
  let v;
  if (vstar.length) {
    const s = pick(vstar, FEATURED_CLIPS, FEATURED_CLIPS, 4), o = pick(vplain, CLIPS_AT_ONCE - s.ids.length, Math.max(s.ids.length, CLIPS_PER_DAY - s.ids.length), 4), ids = [];
    for (let i = 0; i < Math.max(s.ids.length, o.ids.length); i++) { if (i < s.ids.length) ids.push(s.ids[i]); if (i < o.ids.length) ids.push(o.ids[i]); }
    v = { ids, fresh: s.fresh + o.fresh, featured: s.ids.length };
  } else v = pick(lib.videos, CLIPS_AT_ONCE, CLIPS_PER_DAY, 4);
  return { day: n, photos: p.ids, groups: groups_(p.ids, lib, false), focus: focus_(p.ids), videos: v.ids, counts: { files: lib.total, bestPhotos: lib.photos.length, bestVideos: lib.videos.length, newPhotos: p.fresh, newClips: v.fresh, featuredPhotos: p.featured || 0, featuredClips: v.featured || 0, videoSizes: lib.videoSizes } };
}

// Which photos show the same child, so the TV gives each child a turn on the big photo and never
// puts the same child in two spots of the collage at once. Returns one group name per photo.
// The script property PHOTO_GROUPS ({"fileId": "child", ...}) says it for certain photos (a picture
// day sorted by hand; run libraryReport after changing it); a photo not in it that was taken within GROUP_GAP_SECS of a sorted one (the
// same photo uploaded again, or a second phone) goes with the nearest of those. Otherwise, on a day of only that
// day's uploads (byTime), photos taken less than GROUP_GAP_SECS apart count as one child, and on
// other days each photo is its own group.
function groups_(ids, lib, byTime) {
  let set = {};
  try { set = JSON.parse(PropertiesService.getScriptProperties().getProperty('PHOTO_GROUPS') || '{}') || {}; } catch (e) { set = {}; }
  const t = {}; lib.photos.forEach(x => { t[x[0]] = x[3] || 0; if (x[4] !== undefined && x[4] !== null && set[x[0]] === undefined) set[x[0]] = x[4]; });
  const sorted = lib.photos.filter(x => set[x[0]] !== undefined && x[3]).map(x => [x[3], set[x[0]]]);
  const near = ms => {
    let best = null, d = GROUP_GAP_SECS * 1000;
    if (ms) sorted.forEach(([at, c]) => { if (Math.abs(at - ms) <= d) { d = Math.abs(at - ms); best = c; } });
    return best;
  };
  const child = id => set[id] !== undefined ? set[id] : near(t[id]);
  if (!byTime) return ids.map(id => { const c = child(id); return c !== null ? 'c' + c : id; });
  // In the order they were taken: a photo that is not sorted (and not near a sorted one) stays with
  // the photo before it when taken less than GROUP_GAP_SECS later, so one child is never split.
  const g = {};
  let k = 0, prev = 0, cur = null;
  ids.slice().sort((a, b) => (t[a] || 0) - (t[b] || 0)).forEach(id => {
    const c = child(id);
    if (c !== null) cur = 'c' + c;
    else if (!t[id] || !prev || t[id] - prev >= GROUP_GAP_SECS * 1000) cur = 't' + (++k);
    g[id] = cur; prev = t[id] || 0;
  });
  return ids.map(id => g[id]);
}

// Where the faces are in each photo, so the TV can crop it around them (no face cut off). The face
// finder (tools/find_faces.py, run by .github/workflows/tv-faces.yml) looks at each new photo and sends
// it here; it is kept as the script property FACE_<fileId>: "top,bottom,left,right" of all the faces,
// in thousandths of the photo, or "-" when it found none. Photos no longer used drop off by themselves.
// focus_ gives, for each photo: [top, bottom, left, right], [] (no faces), or null (not looked at yet).
function focus_(ids) {
  const all = PropertiesService.getScriptProperties().getProperties();
  return ids.map(id => { const v = all['FACE_' + id]; return !v ? null : v === '-' ? [] : v.split(',').map(Number); });
}
function saveFaces_(body) {
  checkToken_(body.token);
  const props = PropertiesService.getScriptProperties(), used = {};
  library_().photos.forEach(x => { used[x[0]] = 1; });
  const set = {};
  Object.keys(body.faces || {}).forEach(id => {
    if (!used[id]) return;
    const v = body.faces[id];
    set['FACE_' + id] = Array.isArray(v) && v.length === 4 && v.every(n => isFinite(n)) ? v.map(n => Math.max(0, Math.min(1000, Math.round(n)))).join(',') : '-';
  });
  if (Object.keys(set).length) props.setProperties(set, false);
  Object.keys(props.getProperties()).forEach(k => { if (k.indexOf('FACE_') === 0 && !used[k.slice(5)]) props.deleteProperty(k); });
  return { ok: true, saved: Object.keys(set).length };
}

// "Only today's uploads": run this from the editor (or set the script property ONLY_NEW_DAY to a
// date, yyyy-MM-dd) and for the rest of that day the TV shows only the photos and clips added to the
// folder that day, and nothing else: no starred ones, no older ones. The next day it goes back to
// the usual mix by itself. Until at least 2 of that day's photos are in, the usual mix stays on, so
// the slide is never empty. Running TVs switch within 20 minutes; showUsualMix() undoes it early.
function showOnlyTodaysUploads() {
  PropertiesService.getScriptProperties().deleteProperty('ONLY_UPLOADS');
  PropertiesService.getScriptProperties().setProperty('ONLY_NEW_DAY', Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'));
}
// The same, with the uploads of other days: for the rest of today the TV shows only the Christmas
// photo shoot (everything added to the folder from Dec 15, 2026 up to today), and nothing else. When
// photo cards were made from it (see tvCard_), the TV shows the cards, every one of them, instead of
// the camera's own shots.
function showChristmasPhotoshoot() {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  PropertiesService.getScriptProperties().setProperty('ONLY_UPLOADS', '2026-12-15..' + today);
  PropertiesService.getScriptProperties().setProperty('ONLY_NEW_DAY', today);
  dropLib_();
}
// Which photos of the photo shoot are in the folder, and whether each one goes to the TV: one line
// per photo (name, when it was added, size, camera photo or card), in the log.
function photoshootReport() {
  const props = PropertiesService.getScriptProperties(), today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  const span = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(props.getProperty('ONLY_UPLOADS') || '') || [null, '2026-12-15', today];
  const start = dayNo_(span[1]) * 86400 + 6 * 3600, end = (dayNo_(span[2]) + 1) * 86400 + 6 * 3600;
  dropLib_();
  const used = {};
  library_().photos.forEach(x => { used[x[0]] = 1; });
  const rows = allFiles_().filter(f => !f.tvCopy && isPhoto_(f) && created_(f) >= start && created_(f) < end)
    .sort((a, b) => String(a.name).localeCompare(String(b.name), 'en', { numeric: true }))
    .map(f => { const m = f.imageMediaMetadata || {}; return [f.name, Utilities.formatDate(new Date(created_(f) * 1000), TZ, 'MM-dd HH:mm'), (m.width || 0) + 'x' + (m.height || 0),
      cameraShot_(f) ? 'camera' : tvCard_(f) ? 'card' : 'no camera details', used[f.id] ? 'shown' : 'LEFT OUT', f.id].join(' | '); });
  Logger.log(rows.length + ' photos added ' + span[1] + ' to ' + span[2] + ': ' + rows.filter(r => / \| shown \| /.test(r)).length + ' shown, ' + rows.filter(r => /LEFT OUT/.test(r)).length + ' left out');
  for (let i = 0; i < rows.length; i += 40) Logger.log('\n' + rows.slice(i, i + 40).join('\n'));
}
function showUsualMix() {
  PropertiesService.getScriptProperties().deleteProperty('ONLY_NEW_DAY');
  PropertiesService.getScriptProperties().deleteProperty('ONLY_UPLOADS');
}

function inLibrary_(id, kind) { return library_()[kind].some(x => x[0] === id); }

// One photo as a JPEG (Drive converts iPhone HEIC photos for us).
function photo_(id) {
  if (!inLibrary_(id, 'photos')) throw new Error('not in folder');
  const auth = { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } };
  const meta = JSON.parse(UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?fields=thumbnailLink', auth).getContentText());
  if (!meta.thumbnailLink) throw new Error('preview not ready');
  const img = UrlFetchApp.fetch(meta.thumbnailLink.replace(/=s\d+$/, '=s1600'), auth).getBlob();
  return { id, type: img.getContentType() || 'image/jpeg', data: Utilities.base64Encode(img.getBytes()) };
}

// One short clip, sent whole.
function video_(id) {
  if (!inLibrary_(id, 'videos')) throw new Error('not in folder');
  const f = DriveApp.getFileById(id);
  if (f.getSize() > SHORT_VIDEO_MB * 1048576) throw new Error('too large');
  return { id, type: f.getMimeType(), data: Utilities.base64Encode(f.getBlob().getBytes()) };
}

// ---------- TV-sized clips (used by the nightly converter) ----------

function checkToken_(token) {
  const key = PropertiesService.getScriptProperties().getProperty('CONVERTER_TOKEN');
  if (!key || String(token || '') !== key) throw new Error('not allowed');
}

function tvFolder_() {
  const parent = DriveApp.getFolderById(FOLDER_ID), it = parent.getFoldersByName(TV_FOLDER);
  return it.hasNext() ? it.next() : parent.createFolder(TV_FOLDER);
}

// Videos the converter works on: real videos (not screen recordings) that Drive has finished
// processing, up to MAX_SOURCE_MB. Returns [{ id, name, size, secs, starred, needsClip, recent }].
//  - needsClip: the TV can't play it as it is (4K, or heavier than a short clip)
//  - recent: added in the last STILLS_DAYS days, so it also gets still photos
function work_(fresh) {
  const cache = CacheService.getScriptCache(), hit = fresh ? null : cache.get(WORK_KEY);
  if (hit) return JSON.parse(hit);
  const since = Date.now() / 1000 - STILLS_DAYS * 86400;
  const files = allFiles_(), taken = takenTimes_(files);
  // only videos the TV would show: taken in the last MAX_AGE_DAYS days, and not from a past holiday
  const list = files.filter(f => !f.tvCopy && isVideo_(f) && !screenRec_(f) && secs_(f) >= MIN_STILL_SECS && px_(f) > 0 && mb_(f) <= MAX_SOURCE_MB && current_(taken[f.id]))
    .map(f => ({ id: f.id, name: f.name, size: Number(f.size || 0), secs: Math.round(secs_(f) * 10) / 10, starred: f.starred ? 1 : 0, at: created_(f),
      needsClip: secs_(f) >= MIN_CLIP_SECS && (px_(f) > MAX_VIDEO_PX || mb_(f) > SHORT_VIDEO_MB) ? 1 : 0, recent: VIDEO_STILLS && created_(f) >= since ? 1 : 0 }))
    .filter(v => v.needsClip || v.recent)
    .sort((a, b) => b.at - a.at);                       // newest first
  const s = JSON.stringify(list);
  if (s.length < 95000) cache.put(WORK_KEY, s, 600);
  return list;
}

// One video from the converter's list. If the saved list doesn't have it (it may be from before an
// upload, or from an older version of this script), the folder is looked at again before saying no.
function workItem_(id) {
  return work_().find(x => x.id === id) || work_(true).find(x => x.id === id);
}

// What is still to do: videos without their first clip, and recent videos without their first
// still. (The converter saves number 1 last, so "number 1 is there" means the video is finished.)
function todoList_() {
  const made = {};
  allFiles_().forEach(f => { const m = tvOf_(f); if (m && m.n === 1) made[m.src + (m.still ? '~f' : '~c')] = 1; });
  return work_().map(v => ({ id: v.id, name: v.name, size: v.size, secs: v.secs, clips: v.needsClip && !made[v.id + '~c'] ? 1 : 0, stills: v.recent && !made[v.id + '~f'] ? 1 : 0 }))
    .filter(v => v.clips || v.stills);
}

function todo_(token) {
  checkToken_(token);
  CacheService.getScriptCache().remove(WORK_KEY);   // look at the folder again: videos may still be uploading
  const list = todoList_();
  return { v: 2, chunk: CHUNK_MB * 1048576, maxClips: MAX_CLIPS, maxStills: VIDEO_STILLS ? MAX_STILLS : 0, maxClipBytes: SHORT_VIDEO_MB * 1048576, todo: list.slice(0, 300), remaining: list.length };
}

// A video for the converter, as base64. With "from" (a byte position) it sends the next piece of
// CHUNK_MB, so a video of any allowed size can be fetched piece by piece; an empty answer means
// the end. Without "from" it sends the whole video (the first converter; small videos only).
function source_(id, token, from) {
  checkToken_(token);
  const v = workItem_(id);
  if (!v) throw new Error('not a clip to convert');
  if (from === undefined || from === null || from === '') {
    if (v.size > WHOLE_MB * 1048576) throw new Error('too large for one piece');
    return Utilities.base64Encode(DriveApp.getFileById(id).getBlob().getBytes());
  }
  const a = Math.floor(Number(from));
  if (!(a >= 0)) throw new Error('bad position');
  if (a >= v.size) return '';
  const b = Math.min(v.size, a + CHUNK_MB * 1048576) - 1;
  const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + id + '?alt=media',
    { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), Range: 'bytes=' + a + '-' + b }, muteHttpExceptions: true });
  const code = r.getResponseCode();
  if (code !== 206 && !(code === 200 && a === 0 && b === v.size - 1)) throw new Error('Drive answered ' + code);
  return Utilities.base64Encode(r.getContent());
}

// Save a finished clip or still photo next to the others.
// body = { token, src, data (base64), kind: 'clip' | 'still', n }; the first converter sends no kind or n.
function saveClip_(body) {
  checkToken_(body.token);
  const src = String(body.src || ''), still = body.kind === 'still', n = Math.floor(Number(body.n || 1));
  const v = workItem_(src);
  if (!v) throw new Error('not a clip to convert');
  if (still && !VIDEO_STILLS) throw new Error('still photos from videos are switched off');
  if (!(n >= 1 && n <= (still ? MAX_STILLS : MAX_CLIPS))) throw new Error('bad number');
  if (still ? !v.recent : !v.needsClip) throw new Error('not wanted for this video');
  const bytes = Utilities.base64Decode(String(body.data || ''));
  if (still) {
    if (bytes.length < 20000 || bytes.length > 4 * 1048576) throw new Error('bad size');
    if ((bytes[0] & 255) !== 0xFF || (bytes[1] & 255) !== 0xD8 || (bytes[2] & 255) !== 0xFF) throw new Error('not a JPEG');
  } else {
    if (bytes.length < 10000 || bytes.length > SHORT_VIDEO_MB * 1048576) throw new Error('bad size');
    if (String.fromCharCode(bytes[4], bytes[5], bytes[6], bytes[7]) !== 'ftyp') throw new Error('not an MP4');
  }
  const name = tvName_(src, still, n), folder = tvFolder_(), old = folder.getFilesByName(name);
  if (old.hasNext()) return { ok: true, id: old.next().getId(), existed: true };   // sent twice: keep the first
  const file = folder.createFile(Utilities.newBlob(bytes, still ? 'image/jpeg' : 'video/mp4', name));
  file.setDescription((still ? 'Still photo ' + n + ' from ' : n > 1 ? 'Short clip ' + n + ' from ' : '720p copy of ') + v.name + ' for the reception TV');
  if (v.starred) file.setStarred(true);
  dropLib_();
  return { ok: true, id: file.getId() };
}

// Run once from the editor: creates the converter's password and shows it in the log.
function setupConverter() {
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('CONVERTER_TOKEN');
  if (!key) { key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); props.setProperty('CONVERTER_TOKEN', key); }
  tvFolder_();
  Logger.log('Copy this into the GitHub secret FEED_TOKEN: ' + key);
  const list = todoList_();
  Logger.log('Videos waiting: ' + list.filter(v => v.clips).length + ' for short clips, ' + list.filter(v => v.stills).length + ' for still photos');
}

// ---------- food photos ----------

// A food photo from Unsplash for a dish name, cached for 6 hours.
function food_(q) {
  q = String(q).slice(0, 80);
  const key = PropertiesService.getScriptProperties().getProperty('UNSPLASH_ACCESS_KEY');
  if (!key) return { error: 'no key' };
  const cache = CacheService.getScriptCache(), ck = 'food2:' + q.toLowerCase();
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const auth = { headers: { Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' }, muteHttpExceptions: true };
  const r = JSON.parse(UrlFetchApp.fetch('https://api.unsplash.com/search/photos?per_page=10&orientation=landscape&content_filter=high&query=' + encodeURIComponent(q), auth).getContentText());
  // of the 5 best matches, use the one people liked most (usually the most beautiful)
  const p = (r.results || []).slice(0, 5).sort((x, y) => (y.likes || 0) - (x.likes || 0))[0];
  if (!p) return { error: 'none' };
  UrlFetchApp.fetch(p.links.download_location, auth); // Unsplash asks apps to report each use
  const res = { url: p.urls.raw + '&w=900&h=760&fit=crop&auto=format&q=75', credit: p.user.name, link: p.user.links.html + '?utm_source=tinystars_tv&utm_medium=referral' };
  cache.put(ck, JSON.stringify(res), 21600);
  return res;
}

// ---------- Children of the day ----------
function kidsFolder_() {
  const it = DriveApp.getFoldersByName(KIDS_FOLDER);
  return it.hasNext() ? it.next() : DriveApp.createFolder(KIDS_FOLDER);
}
function roster_() {
  const it = kidsFolder_().getFilesByName('roster.json');
  return it.hasNext() ? JSON.parse(it.next().getBlob().getDataAsString()) : [];
}
const shuffle_ = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Saves the class list from Lillio: [{id, name, room, photo, bday}], where photo is the Lillio
// profile-picture link (those links work for 36 hours) and bday is "MM-DD" (no year).
// Run again whenever children join or leave.
function importKids_(list) {
  const folder = kidsFolder_(), old = roster_(), oldFile = {}, oldSrc = {};
  old.forEach(k => { if (k.file) { oldFile[k.id] = k.file; oldSrc[k.id] = k.src; } });
  const out = list.filter(k => k && k.id && k.name).map(k => {
    const src = String(k.photo || '').split('?')[0];   // the same picture keeps the same address
    let file = src && src === oldSrc[k.id] ? oldFile[k.id] : '';
    if (k.photo && !file) {
      try {
        const r = UrlFetchApp.fetch(k.photo, { muteHttpExceptions: true });
        if (r.getResponseCode() === 200 && /^image\//.test(r.getHeaders()['Content-Type'] || 'image/jpeg')) file = folder.createFile(r.getBlob().setName(k.id + '.jpg')).getId();
      } catch (e) {}
    }
    const bday = /^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(k.bday || '')) ? String(k.bday) : '';
    return { id: String(k.id), name: String(k.name).slice(0, 30), room: String(k.room || '').slice(0, 40), file: file || oldFile[k.id] || '', src: file ? src : (oldSrc[k.id] || ''), bday: bday };
  });
  // photos that are no longer used (replaced, or the child has left) go to the trash
  const used = {}; out.forEach(k => { used[k.file] = 1; });
  Object.keys(oldFile).forEach(id => { if (!used[oldFile[id]]) { try { DriveApp.getFileById(oldFile[id]).setTrashed(true); } catch (e) {} } });
  const it = folder.getFilesByName('roster.json'), json = JSON.stringify(out);
  if (it.hasNext()) it.next().setContent(json); else folder.createFile('roster.json', json, 'application/json');
  clearKidsCache_();
  const res = { children: out.length, withPhoto: out.filter(k => k.file).length, withBirthday: out.filter(k => k.bday).length };
  Logger.log(JSON.stringify(res));
  return res;
}

// The children for a day. The first request for a new day takes the next 3 from a shuffled list;
// when everyone has had a turn, the list is shuffled again. New children join the current round.
// The TV asks for today on open days and for the next open day on closed days (up to 4 days
// ahead), so a PD day or holiday doesn't use anyone's turn. Each day's picks are kept, so they
// stay the same whether they're asked for early or on the day.
function kids_(want) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  let day = today;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(want || ''))) {
    const ahead = (Date.parse(want) - Date.parse(today)) / 86400000;
    if (ahead >= 0 && ahead <= 4) day = String(want);
  }
  const wd = new Date(day + 'T12:00:00Z').getUTCDay();
  if (wd === 0 || wd === 6) return { date: day, kids: [] };   // weekend
  const cache = CacheService.getScriptCache(), ck = 'kids:' + day, hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const hit2 = cache.get(ck);
    if (hit2) return JSON.parse(hit2);
    const roster = roster_(), byId = {};
    roster.forEach(k => { byId[k.id] = k; });
    if (!roster.length) return { date: day, kids: [] };
    const props = PropertiesService.getScriptProperties();
    let st = JSON.parse(props.getProperty('KIDS_STATE') || '{}');
    const days = {};   // picks already made for today and the next few days
    Object.keys(st.days || {}).forEach(d => { if (d >= today) days[d] = st.days[d]; });
    if (!days[day] || !days[day].every(id => byId[id])) {
      const ids = roster.map(k => k.id);
      let order = (st.order || []).filter(id => byId[id]), pos = Math.min(st.pos || 0, order.length);
      const seen = {}; order.forEach(id => { seen[id] = 1; });
      shuffle_(ids.filter(id => !seen[id])).forEach(id => order.splice(pos + Math.floor(Math.random() * (order.length - pos + 1)), 0, id));
      let picks = order.slice(pos, pos + KIDS_PER_DAY);
      pos += picks.length;
      if (picks.length < KIDS_PER_DAY) {   // end of a round: start a new one; today's children go last in it
        const got = {}; picks.forEach(id => { got[id] = 1; });
        order = shuffle_(ids.filter(id => !got[id])).concat(shuffle_(picks.slice()));
        const more = order.slice(0, Math.min(KIDS_PER_DAY - picks.length, Math.max(0, order.length - picks.length)));
        picks = picks.concat(more);
        pos = more.length;
      }
      days[day] = picks;
      st = { days: days, order: order, pos: pos };
      props.setProperty('KIDS_STATE', JSON.stringify(st));
    }
    const kids = days[day].map(id => byId[id]).filter(Boolean).map(k => {
      let photo = '', type = '';
      if (k.file) { try { const b = DriveApp.getFileById(k.file).getBlob(); photo = Utilities.base64Encode(b.getBytes()); type = b.getContentType(); } catch (e) {} }
      return { name: k.name, room: k.room, photo: photo, type: type };
    });
    const res = { date: day, kids: kids };
    cache.put(ck, JSON.stringify(res), 21600);
    return res;
  } finally {
    lock.releaseLock();
  }
}

// Birthdays from one day to another (inclusive, "yyyy-MM-dd"). The TV asks on open days for today
// up to the day before it next opens, so weekend and holiday birthdays are celebrated the day before.
// Only short ranges starting in the next few days are answered, so the list can't be read ahead.
function bdays_(from, to) {
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'), iso = /^\d{4}-\d{2}-\d{2}$/;
  if (!iso.test(String(from || ''))) from = today;
  if (!iso.test(String(to || ''))) to = from;
  const ahead = (Date.parse(from) - Date.parse(today)) / 86400000, span = (Date.parse(to) - Date.parse(from)) / 86400000;
  if (ahead < 0 || ahead > 4 || span < 0 || span > 12) return { from: from, to: to, kids: [] };
  const cache = CacheService.getScriptCache(), ck = 'bd:' + from + ':' + to, hit = cache.get(ck);
  if (hit) return JSON.parse(hit);
  const days = {};
  for (let i = 0; i <= span; i++) days[Utilities.formatDate(new Date(Date.parse(from) + i * 86400000 + 12 * 3600000), 'UTC', 'MM-dd')] = Utilities.formatDate(new Date(Date.parse(from) + i * 86400000 + 12 * 3600000), 'UTC', 'yyyy-MM-dd');
  if (days['02-28']) { const y = +days['02-28'].slice(0, 4); if (!((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0)) days['02-29'] = days['02-28']; }   // leap-day birthdays on Feb 28 in other years
  const kids = roster_().filter(k => k.bday && days[k.bday]).sort((a, b) => days[a.bday] < days[b.bday] ? -1 : days[a.bday] > days[b.bday] ? 1 : a.name < b.name ? -1 : 1).slice(0, 8).map(k => {
    let photo = '', type = '';
    if (k.file) { try { const b = DriveApp.getFileById(k.file).getBlob(); photo = Utilities.base64Encode(b.getBytes()); type = b.getContentType(); } catch (e) {} }
    return { name: k.name, room: k.room, day: days[k.bday], photo: photo, type: type };
  });
  const res = { from: from, to: to, kids: kids };
  if (JSON.stringify(res).length < 95000) cache.put(ck, JSON.stringify(res), 3600);
  return res;
}

// Run from the editor: how many photos and clips were taken each week, and how many are used.
function libraryReport() {
  const all = allFiles_(), taken = takenTimes_(all), wk = {};
  all.forEach(f => {
    const t = taken[f.id], type = isPhoto_(f) ? (f.tvCopy ? 'tv stills' : 'photos') : isVideo_(f) ? (f.tvCopy ? 'tv clips' : 'videos') : 'other';
    const d = t ? new Date(t) : null, week = d ? Utilities.formatDate(new Date(t - ((d.getDay() + 6) % 7) * 86400000), TZ, 'MMM d') : 'unknown';
    wk[week] = wk[week] || {}; wk[week][type] = (wk[week][type] || 0) + 1;
  });
  Object.keys(wk).sort((a, b) => (Date.parse(a + ' 2026') || 0) - (Date.parse(b + ' 2026') || 0)).forEach(k => Logger.log('week of ' + k + ': ' + JSON.stringify(wk[k])));
  const noCam = all.filter(f => isPhoto_(f) && !f.tvCopy && !cameraShot_(f) && !tvCard_(f));
  Logger.log('photo cards shown (no camera details): ' + all.filter(f => isPhoto_(f) && !f.tvCopy && !cameraShot_(f) && tvCard_(f)).length);
  Logger.log('left out (not camera photos): ' + noCam.length + ' ' + JSON.stringify(noCam.slice(0, 30).map(f => f.name)));
  Logger.log('left out (screen recordings): ' + JSON.stringify(all.filter(f => isVideo_(f) && screenRec_(f)).map(f => f.name)));
  // videos added in the last two days that get no clip or still, and why
  const lately = Date.now() / 1000 - 2 * 86400;
  Logger.log('new videos left out: ' + JSON.stringify(all.filter(f => !f.tvCopy && isVideo_(f) && created_(f) >= lately).map(f =>
    screenRec_(f) ? f.name + ': screen recording' : !px_(f) ? f.name + ': Drive is still processing it' : secs_(f) < MIN_STILL_SECS ? f.name + ': too short (' + secs_(f).toFixed(1) + ' s)'
      : mb_(f) > MAX_SOURCE_MB ? f.name + ': too big' : secs_(f) < MIN_CLIP_SECS ? f.name + (VIDEO_STILLS ? ': still photo only (' : ': too short for a clip (') + secs_(f).toFixed(1) + ' s)' : '').filter(String)));
  CacheService.getScriptCache().removeAll([LIB_KEY, WORK_KEY]);
  const lib = library_();
  Logger.log('used now: ' + lib.photos.length + ' photos, ' + lib.videos.length + ' clips (last ' + MAX_AGE_DAYS + ' days, past holidays left out)');
}

// Run from the editor to start the children's rotation over (everyone gets a fresh turn).
function resetKidsRotation() {
  PropertiesService.getScriptProperties().deleteProperty('KIDS_STATE');
  clearKidsCache_();
}
function clearKidsCache_() {
  const keys = [];
  for (let i = 0; i <= 5; i++) keys.push('kids:' + Utilities.formatDate(new Date(Date.now() + i * 86400000), TZ, 'yyyy-MM-dd'));
  CacheService.getScriptCache().removeAll(keys);
}

// Run this once from the editor to check everything works.
function test() {
  Logger.log(JSON.stringify(today_()));
}
