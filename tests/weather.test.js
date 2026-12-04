// Runs the TV page's weather code (the part between the weather-parse markers in index.html) against
// data shaped like Environment Canada's city page for Grande Prairie (api.weather.gc.ca,
// collections/citypageweather-realtime/items/ab-31), and checks that the whole page script parses.
//   node tests/weather.test.js
const fs = require('fs'), path = require('path'), vm = require('vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok   ' : 'FAIL ') + name + (extra !== undefined ? '  ' + extra : '')); if (!ok) fails++; };

// the page's scripts all parse
const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
let parsed = true;
scripts.forEach(code => { try { new vm.Script(code); } catch (e) { parsed = false; console.log(e.message); } });
check('every script on the TV page parses', scripts.length > 0 && parsed);

const block = html.slice(html.indexOf('/* weather-parse:start'), html.indexOf('/* weather-parse:end */'));
check('the weather code is marked for testing', block.length > 200);
const ctx = {};
vm.createContext(ctx);
vm.runInContext(block + '\nthis.ecccWx = ecccWx; this.wxIcon = wxIcon;', ctx);
const { ecccWx, wxIcon } = ctx;

// Environment Canada wraps each value as { en, fr }
const t = (en, fr) => ({ en, fr: fr === undefined ? en : fr });
const temp = (cls, v) => ({ class: t(cls), unitType: t('metric'), units: t('C'), value: t(v) });
const period = (name, value, cls, v, sky) => ({
  period: { textForecastName: t(name), value: t(value) },
  temperatures: { temperature: [temp(cls, v)] },
  abbreviatedForecast: { icon: { value: 0 }, textSummary: t(sky) },
});
const sample = {
  currentConditions: {
    station: { value: t('Grande Prairie Airport') }, condition: t('Partly Cloudy'), iconCode: { value: 32 },
    temperature: { units: t('C'), value: t(-19.7) }, windChill: { value: t(-25) },
  },
  riseSet: { sunrise: t('2026-12-04T16:02:00Z'), sunset: t('2026-12-04T23:29:00Z') },
  forecastGroup: { forecasts: [
    period('Today', 'Friday', 'high', 0, 'A mix of sun and cloud'),
    period('Tonight', 'Friday night', 'low', -2, 'Chance of flurries'),
    period('Saturday', 'Saturday', 'high', -3, 'A mix of sun and cloud'),
    period('Saturday night', 'Saturday night', 'low', -8, 'Cloudy periods'),
    period('Sunday', 'Sunday', 'high', 4, 'Sunny'),
    period('Sunday night', 'Sunday night', 'low', -2, 'Clear'),
    period('Monday', 'Monday', 'high', 4, 'Sunny'),
    period('Monday night', 'Monday night', 'low', 0, 'Cloudy periods'),
  ] },
};

const w = ecccWx(sample);
check('the temperature is Environment Canada\'s reading', w.src === 'eccc' && w.temp === -19.7, w.temp);
check('wind chill is shown the way weather.gc.ca shows it', w.feels && w.feels[0] === 'Wind chill' && w.feels[1] === -25, JSON.stringify(w.feels));
check('the condition words and picture come from Environment Canada', w.label === 'Partly Cloudy' && w.icon === 'cloudsun');
check('each day gets its high from the day and its low from the night', JSON.stringify(w.days.map(d => [d.name, d.hi, d.lo])) ===
  JSON.stringify([['Friday', 0, -2], ['Saturday', -3, -8], ['Sunday', 4, -2], ['Monday', 4, 0]]), JSON.stringify(w.days.map(d => [d.name, d.hi, d.lo])));
check('a day\'s picture is its daytime forecast', w.days[0].icon === 'cloudsun' && w.days[2].icon === 'sun');
check('sunrise and sunset are kept for the night picture', w.rise === Date.parse('2026-12-04T16:02:00Z') && w.set === Date.parse('2026-12-04T23:29:00Z'));

// in the evening the forecast starts with "Tonight": today has only a low
const evening = JSON.parse(JSON.stringify(sample));
evening.forecastGroup.forecasts.shift();
const we = ecccWx(evening);
check('evening forecast: today has a low and no high', we.days[0].name === 'Friday' && we.days[0].hi === null && we.days[0].lo === -2 && we.days[0].icon === 'snow');

// no wind chill (mild day), and a station that reports no condition words
const mild = JSON.parse(JSON.stringify(sample));
delete mild.currentConditions.windChill;
mild.currentConditions.condition = t('');
const wm = ecccWx(mild);
check('no wind chill: nothing extra is shown', wm.feels === null);
check('no condition words: today\'s forecast words are used', wm.label === 'A mix of sun and cloud');

const broken = JSON.parse(JSON.stringify(sample));
broken.currentConditions.temperature.value = t('');
let threw = false;
try { ecccWx(broken); } catch (e) { threw = true; }
check('a missing reading is an error (so the last good reading stays up)', threw);

const icons = { 'Chance of flurries': 'snow', 'Light Snow': 'snow', 'Blowing Snow': 'snow', 'Ice Crystals': 'snow', 'Rain showers': 'rain',
  'Freezing drizzle': 'rain', 'Fog': 'fog', 'Haze': 'fog', 'Mostly Cloudy': 'cloud', 'Cloudy': 'cloud', 'Cloudy periods': 'cloudsun',
  'A mix of sun and cloud': 'cloudsun', 'Mainly Sunny': 'sun', 'Sunny': 'sun', 'Clear': 'sun', 'Thunderstorm': 'bolt' };
const wrong = Object.entries(icons).filter(([words, pic]) => wxIcon(words) !== pic).map(([words]) => words + ' -> ' + wxIcon(words));
check('Environment Canada\'s words get the right picture', wrong.length === 0, wrong.join(', '));

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exitCode = fails ? 1 : 0;
