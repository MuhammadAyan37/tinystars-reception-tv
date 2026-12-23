# Tiny Stars Reception TV

A full-screen 1920×1080 welcome display for the Tiny Stars Daycare & OSC reception TV. Six slides rotate every 15 seconds, plus a birthday slide on days with a birthday. The moments slide stays up for 36 seconds:

1. **Welcome & live dashboard**: greeting, parent reminders (an upcoming closure is added automatically a week ahead), classroom photo, live clock, Grande Prairie weather, opening hours, Google review QR code
   - **Merry Christmas!** (only in the Christmas season, right after the welcome): see Christmas look below
   - **Happy birthday!** (only on birthdays, right after the welcome): see Birthdays below
2. **Today's menu**: today's meals, or tomorrow's (or the next open day's) after closing time, on weekends and on PD days, with a note when the centre is closed: breakfast, lunch and evening snack, each with food-group tags and a food photo picked automatically for that day's dish, plus a nut-free badge (November & December 2026 menus are already entered)
3. **About Tiny Stars**: who we are, our rooms, classroom photos and a daily "Did you know?" fact
   - **Red velvet Christmas look**: with `CONFIG.christmas.look: "velvet"` every slide uses the countdown's red velvet background with light text and gold, for the whole Christmas season. Set it to `""` to go back to each weekday's own look.
   - **Ugly Sweater Day** (only on that day, right after the welcome slide): the whole screen turns into red knitting, with "UGLY SWEATER DAY" and a little reindeer sweater knitted in, and a sewn-on label with the date and that day's words. It shows on the day in `CONFIG.holidays.days` whose `icon` is `"sweater"`, so next year only that date needs changing. Add `?sweater=1` to the address to see it on any other day.
   - **Pajama Day** (only on that day, right after the sweater slide's place): the whole screen turns into midnight-blue flannel pajamas with a moon-and-star print, "Pajama Day" and a sleepy crescent moon in soft puff print, and a label with the date and that day's words (the first sentence in bold). It shows on the day in `CONFIG.holidays.days` that has `slide: "pajama"`. Add `?pajama=1` to the address to see it on any other day.
   - **Christmas countdown** (only in the Christmas season, until Christmas Eve, right after About Tiny Stars): a red velvet page with a big "8 sleeps until Christmas", four of today's photos in gold ornaments (one changes every 5 seconds; the crop centres on the faces when the feed knows them), the next day families are invited to, and a timeline of the Holidays at Tiny Stars days (the `short` names in `CONFIG.holidays.days`) with today marked and Christmas Day at the end. Remove `"countdown"` from `CONFIG.slides` to hide it.
4. **Moments at Tiny Stars**: photos and a montage of short video clips from the Google Drive folder "All tinystars". Every time the slide comes round it shows different photos, and the set changes every day.
5. **Educator of the day, children of the day & dates to remember**: a different educator every day from the Lillio staff list, with a thank-you note; three children of the day with their Lillio profile photo (see below); the next three dates with a countdown, and days until winter break
6. **Weekly learning & themes**: Infant & Toddler, Preschool & Pre-K and OSC, with each day's activity and today highlighted (in the Christmas season, the Holidays at Tiny Stars calendar instead)

Story time (a short children's story with an animal friend) is switched off. Its page is still in the file: add `"story"` after `"menu"` in `slides` in CONFIG to bring it back.

The display handles weekends, the time after closing, PD days and holiday closures by itself. Weather comes from Environment Canada, the same numbers as weather.gc.ca: the temperature and wind chill measured at Grande Prairie Airport and Environment Canada's forecast for Grande Prairie (city page `ab-31`, through their open data service api.weather.gc.ca; no account or key needed). The TV checks for a new reading every 4 minutes (`refreshMinutes` in `index.html`; Environment Canada itself posts a new airport reading about once an hour). If Environment Canada can't be reached, the last reading stays up for 6 hours, and only then does Open-Meteo fill in.

## Daily photos, videos and food photos

A small Google Apps Script ("Tiny Stars TV photo feed", owned by marketing@tinystars.ca) does this. Its code is in `feed/Code.gs`.

- **To add photos or videos:** put them in the Google Drive folder **All tinystars**. Nothing else is needed: new uploads reach the TV within about 20 minutes and go first in line, and the TV picks a new set every day. When many new ones arrive at once (a snow day), the TV shows only the new ones that day: it holds 60 photos and 30 clips at a time, and every half hour half of them move on to the next, so every new upload is on screen the same day (even a big batch uploaded at lunch is all shown before closing).
- **Only recent ones are used.** Anything taken more than 90 days ago is left out (`MAX_AGE_DAYS`), and holiday photos drop off a few days after the holiday (`SEASONS`: Halloween photos stop after November 7). Run `libraryReport()` in the Apps Script editor to see how many photos and clips were taken each week and how many are in use.
- **Only the best ones are used.** Photos taken a few seconds apart (bursts and retakes) count as one shot, and only the sharpest of each is kept. Screenshots and small images are skipped, as are clips shorter than 1 second (accidental taps) or larger than 12 MB. Run `libraryReport()` to see which new videos were left out and why.
- **Long and 4K videos are turned into short clips automatically.** The Fire TV Stick can't play iPhone 4K video, or long heavy videos, smoothly. So every night a GitHub workflow (`.github/workflows/tv-clips.yml`, running `tools/convert_clips.py`) cuts each new video into short 720p clips of up to 8 seconds: one from a short video, two or three from different moments of a long one. It saves them in the Drive subfolder **TV clips (made automatically)**. Videos uploaded during the day need a run by hand (**Actions → Make TV-sized clips → Run workflow**) to play the same day; `python3 tools/convert_clips.py --check` only asks how many are waiting. Videos up to 500 MB are handled (about 3 minutes of iPhone 4K). The TV only ever plays clips that are 1080p or smaller, 12 to 30 at a time. If a clip still stutters, the screen switches to photos for the rest of the day by itself.
- **Still photos from videos are switched off.** The workflow can also save still frames from new videos, but frames from videos aren't composed like photos (backs of heads, boots, people cut off), and on a day with many videos they pushed the real photos off the TV. So the TV shows only real photos, and videos play as clips. To bring stills back, set `VIDEO_STILLS = true` in `feed/Code.gs`. Delete a video from the folder and its clips leave the TV too.
- The workflow needs two repository secrets: `FEED_URL` (the feed's address, as in `index.html`) and `FEED_TOKEN` (the password that `setupConverter()` in the Apps Script prints). You can also run it by hand: **Actions → Make TV-sized clips → Run workflow**, for example right after uploading a batch of videos. Three workers share the videos, and a run started by hand keeps looking for videos that are still uploading for 8 minutes after it runs out of work.
- **To feature something:** star it in Google Drive. Starred photos are on the TV every day and go every other photo, so they fill about half of the moments slide; the other photos (new uploads first) take turns beside them, so every new upload is still on screen the same day. Videos work the same way: a starred video (or one of its TV clips) plays every day, every other clip, and the newest uploads take the other spots, so the TV plays the featured clips and the new ones and little else. A video shot in the middle of a starred set of photos is featured with them (IMG_9836.MOV between the starred IMG_9835 and IMG_9837), so starring the photos of an activity brings its videos along. Unstar them to go back to the usual mix. (Since Dec 7 the Dec 4 painting photos are starred.)
- **To show only today's uploads:** open the feed script and run `showOnlyTodaysUploads` (or set the script property `ONLY_NEW_DAY` to a date, `yyyy-MM-dd`). For the rest of that day the moments slide shows all the photos and clips added to the folder that day (up to 150 photos), and nothing else: no starred ones, no older ones. Photos taken a few seconds apart with the same phone count as one shot (and so does the same photo uploaded twice), but two phones taking pictures at the same moment are two shots. Running TVs switch within 20 minutes. The next day the usual mix comes back by itself; `showUsualMix` ends it early. To show the uploads of other days instead (only the Christmas photo shoot, everything added from Dec 15 up to today), run `showChristmasPhotoshoot`, or set the script property `ONLY_UPLOADS` to `yyyy-MM-dd..yyyy-MM-dd` along with `ONLY_NEW_DAY`; it ends the same way. When photo cards were made from the shoot, the TV shows the cards, every one of them (mixed, so one child's cards don't come one after another), and not the camera's own shots; the very same card added twice shows once. While the shoot is shown, every photo of it is kept: photos taken a few seconds apart are not put together as a burst, so a child's ten photos are ten on the TV. `ONLY_NEW_DAY` can name several days, comma-separated: `2026-12-18,2026-12-21` shows the shoot on a Friday and again on the Monday after, and the usual mix on the weekend in between. The group cards (a class with its educators) take turns on their own, up to 30 at a time beside up to 150 other cards, and the feed tells the TV which they are (a wide card is a group card unless its name starts with "Tiny Stars Christmas photo"). To keep a file off the TV without deleting it (a child whose photos must not be shown, or a second copy of a card), put its Drive file id in the script property `TV_HIDE` (ids separated by commas). Cards can also be added at the size the TV gets (1143 x 1600, or 1600 x 1378 for a group card). `photoshootReport` lists each photo of the shoot in the log, and whether it goes to the TV. Until at least 2 of that day's photos are in, the usual mix stays on, so the slide is never empty.
- **Christmas photo cards:** on the days in `CONFIG.photoCards` (Dec 16 to 24, 2026) the moments slide shows every photo on the ivory "Merry Christmas" keepsake card, on the red velvet of the Christmas countdown, three cards side by side with the middle one big (each child gets a turn there, every 10 seconds, and no child is on two cards at once). It replaces the collage and the clips on those days. When the feed names group cards (during a photo shoot, see above), the card on the left is always a class group photo, a different one each time it changes, and the big card and the one on the right go to the children. A card uploaded to Drive (1740×2436, or 2244×1932 for a group photo) is shown as it is, whole. Any other photo is placed inside the same card on the TV (`assets/card-frame.jpg`, `assets/card-frame-wide.jpg`), so every child's photo looks the same. A card and the photo it was made from are shown once. Cards have no camera details, so the feed only accepts JPEGs in exactly those two sizes added from Dec 16 on (`tvCard_` in `feed/Code.gs`). On other days uploaded cards are left out and the slide is the usual collage.
- **The staff party on the TV (Dec 22 to 24, 2026):** on the days in `STAFF_SHOW` (`feed/Code.gs`) the feed sends only the files in the folder whose names start with "Tiny Stars staff party" (the certificate photos, Secret Santa, the group photos, moments taken from the party videos, and the short party clips), every one of them, mixed, and none of the children's photos. On the card slide the card on the right plays the party clips one after another (up to 8 seconds each) inside a staff party card (`assets/card-frame-party.jpg`), kept straight so the TV plays it smoothly; the other two cards are the photo cards. If the TV can't play the clips smoothly, it shows photo cards only for the rest of the day. To add a picture, upload it to Drive as a card with a name starting "Tiny Stars staff party"; running TVs pick it up within about 40 minutes. On these days the moments slide stays up for 60 seconds and the cards change every 5 seconds. Every card comes once before any comes again (while the rest are still loading, a card stays up rather than show one that was just there), and the same for the clips: the one played fewest times is next, and the same clip never plays twice in a row (if it is the only one loaded so far, the card shows a photo until the next visit). The hosts at the mic (the cards "featured IMG_1876" to "featured IMG_1879") load first and take every fourth turn on the big card; the speech clips (`IMG_1868`, `IMG_1875`, `IMG_1889`) come round twice as often as the others (`STAFF_SHOW.feature` in `feed/Code.gs`). On Dec 25 the usual mix comes back by itself.
- **One photo per child in the collage:** the moments collage never shows the same child twice at once, and the big photo goes round the children so each gets a turn before anyone has a second one (a different photo of them each time). While the slide is up, also when the TV is paused on it, the big photo moves on to the next child every 10 seconds and the small ones change one at a time in between. A TV paused on a slide stays paused on it when it reloads to pick up an update, and a TV paused on the photo slide keeps loading the rest of the day's photos and new uploads (only a playing clip makes it wait). Every photo fills its tile, sharp: the TV keeps the upper part of a tall photo, where faces usually are, and for a photo whose people are lower down (a group photo) the feed tells the TV which band to keep in view, so everyone stays in. That band is the script property `FACE_<fileId>` ("top,bottom,left,right" in thousandths of the photo); set it by hand for a group photo, or let the face finder (`tools/find_faces.py`, the YuNet face detector from the OpenCV model zoo, run with the converter's `FEED_URL` and `FEED_TOKEN`) fill it in: it looks at each photo once and sends the feed only the box around the faces. Positions of photos no longer used drop off by themselves. The feed says which photos show the same child: the script property `PHOTO_GROUPS` (`{"fileId": childNumber, ...}`, for a picture day sorted by hand; run `libraryReport` after changing it), with copies of the same shot uploaded again and photos taken seconds after a sorted one going with that child. Other photos of a day of only that day's uploads count as one child while taken less than 30 seconds apart. On usual days each photo is its own.
- **Food photos** come from Unsplash, matched to each dish on the menu, with the photographer's name shown. The Unsplash key is saved in the script's **Script Properties** (`UNSPLASH_ACCESS_KEY`), never in this code.
- The Drive folder stays private. The TV only receives the day's picks, one file at a time.

## Children of the day

Each open day, three children are picked from the Lillio class lists and shown under the educator with their profile photo, first name and room. Everyone gets a turn before anyone is picked twice (about 8 weeks for the whole centre), and PD days, holidays and weekends don't use anyone's turn: on a closed day the TV shows the next open day's children as "Tomorrow's children of the day" (or "Monday's" on a weekend), the same three who are shown on that day. If two children share a first name, their last initial is added. A child without a Lillio profile photo shows their initial.

The class list and photos are kept privately in the Google Drive folder "TV · Children of the day (from Lillio)" (marketing@tinystars.ca), never in this code. The TV only receives today's three children. When children join or leave, the list is synced again from Lillio. To start the rotation over, run `resetKidsRotation` in the Apps Script editor. Set `childrenOfDay: false` in CONFIG to hide the row.

## Birthdays

A "Happy birthday!" slide comes right after the welcome screen, but only on days with a birthday. Each child gets their Lillio photo with a party hat, their first name, room and the day. No age is shown. Birthdays on weekends and closed days are celebrated on the last open day before. The birthdays come from Lillio (month and day only) and are kept with the private class list in Drive. Set `birthdays: false` in CONFIG to turn the slide off.

## Educator of the day

A different educator from `educators.list` every day. To choose the educator for a particular day, add the date and their name to `educators.byDate`, for example `"2026-12-01": "Jasjit"`. An educator with a `role` (such as "Director") shows the role instead of a room.

## A different design every weekday

Each weekday the whole TV changes its look: layout, letters, cards and colours. Every slide follows the day's design.

| Day | Design | Look |
| --- | --- | --- |
| Monday | `night` | Dark night sky with stars, photo on the right, four cards along the bottom |
| Tuesday | `paper` | Light cream paper, serif headlines, photo on the left, one white strip of facts |
| Wednesday | `block` | Deep green, big type, the photo from top to bottom down the right side |
| Thursday | `playroom` | Light pastels and round shapes, facts on top, photo in a white frame below |
| Friday | `spotlight` | Bright blue with white cards, greeting centred, one big photo in the middle |
| Saturday & Sunday | `night` | Same as Monday |

Change which design goes with which day in `design` in CONFIG (`index.html`), or set `on: false` to keep Monday's look every day. To see a design on any day, add `?design=paper` (or a weekday, like `?design=friday`) to the address. The switch happens by itself at midnight.

## Staff Christmas celebration (the party slideshow)

On the days in `party.days` in CONFIG (`index.html`) the TV shows `party.html` instead of the usual slides, and goes back to the usual TV by itself the day after the last date. Delete the `party` line to end it early; running TVs follow within about 10 minutes. Add `?party=1` to the address to see the party on any other day, or `?party=0` to see the usual TV on a party day.

Left alone, the slideshow plays for about 38 minutes before it repeats (each photo slide stays up 7 seconds, the pages with words to read longer):

1. **Welcome**, with four of the Christmas class photos.
2. **One page per staff member**, in the order of the list in `party-config.js` (the same order as the printed certificates): their name, their award title, the lines written for them, and their certificate beside it (the printed certificate's layout; burgundy and forest green take turns, and so does the side the certificate is on).
3. **Photos and thank-yous**: a letter of appreciation, then photo slides in six layouts with the Christmas photo cards and the class group photos, and between them a "thank you" page, the roll of honour with every name and title, a second letter and Christmas wishes. The photos come from the Drive feed (the same feed, and the same hidden list `TV_HIDE`, as the usual TV, so no photo is stored in this repository). On a day the feed is not showing the photo shoot, the party asks it for one of the days in `photoDays`.

**At the ceremony, from a phone:** `control.html` is a remote with all the names. Tap a name and that person's page comes up on the TV and stays; **Next person** and **Back** move one person, and there are buttons for the welcome page, the thank-you page and playing by itself again. The top of the page shows what is on the TV. It only works when opened from its full link, which ends with `#k=` and a key: the phone signs every command with that key and the TV checks the signature with the public key in `party-config.js`, so the page without the key, or anyone who only reads this repository, cannot change the TV. The key is not in the repository. Commands travel through two free public MQTT brokers at once (`party-relay.js`), so one of them being down does not matter. To make a new key (after a link has been shared too widely), make a new P-256 key pair, put its public `x` and `y` in `remote` in `party-config.js`, and use its private `d` after `#k=`.

**At the ceremony, with the TV remote:** press **Up** and the first person's page comes up and stays. **Right** shows the next person, **Left** the one before, so each page can go up as the name is called. **Select** (or Play/Pause) lets it play by itself again, or holds whatever page is up. A page that is being held stays held when the TV reloads itself for an update.

**The memories video:** tap **▶ Memories video** on the phone remote and the film plays on the TV with its music, then the slideshow comes back. **Stop video** ends it early; on the TV remote, OK pauses and Left returns to the slideshow. If the TV's browser will not start sound by itself, the TV says to press OK once. The film shows the children, and this repository is public, so it is kept here only as encrypted pieces (`assets/memories2/m-01.bin` and so on: the long film, 3 minutes 20, with the year's memories from the Drive folder; `assets/memories` holds the first, two-minute one); the key is in no file. The phone remote makes it from its own private key and sends it wrapped for that one TV, so only someone with the remote's link can play it. The TV fetches the pieces ahead of time, so it starts a few seconds after the tap. **Slide before / Next slide** on the phone step through the other pages (photos, letters, wishes), not the people.

**Mostly the team:** about four pictures in every five on the photo slides are the team: the "Tiny Stars team memory" cards (team day, Halloween, field trips, the first snow; they are in the private Drive folder "Christmas photo cards for the TV" and listed in `party-config.js` as `teamPhotos`) and the class photos with their educators. The rest are the children's Christmas portraits.

**The welcome page stays alive:** while it is up (held for a long time before the ceremony, for instance) its photos keep changing, one every 3.5 seconds (`photoSwap`), and they are the team's own photos (`teamPhotos`), not the class photos. The welcome and thank-you pages each have four looks, `welcomeStyle` and `thanksStyle` in `party-config.js` ("A" to "D"); `?welcome=B&thanks=C` in the address shows a look without changing the file.

**On a Fire TV stick (or a laptop) with a projector:** open the same address in the stick's Silk browser. Its remote moves a pointer, so the middle button is a click: a click anywhere starts a memories video that is waiting for OK, and pauses or plays it while it is on. The phone remote works as on the TV.

**If the TV cuts off the edges of the page** (some TVs enlarge their picture): press **Down** on the TV remote, or tap **Smaller** on the phone remote. The page gets 2% smaller each time and a gold frame shows its edge for a few seconds; stop when the frame is visible on all four sides. The TV remembers its size (after 70% the Down key goes back to 100%; **Bigger** on the phone undoes a step). The size every TV starts from is `fit` in `party-config.js` (84 for the party TV, 100 fills the screen), and `?fit=90` in the address sets it too.

The look is a dark room lit by warm lamps (deep green and deep burgundy take turns), with a string of fairy lights that twinkles. `tools/party_backdrop.py` draws those pictures (the `assets/party-…` files); nothing in them is a photo.

Everything you can change is in `party-config.js`: the names, award titles and messages (`staff`, first names only), how many seconds each kind of slide stays up (`seconds`) and how many photo slides there are (`photoSlides`). The TV and the phone remote both read that file.

## The video page (the memories video and the party video)

The usual slides have a video page (`"film"` in `slides`, the videos in `films` in CONFIG): every time round, one video plays on the whole screen of the TV, then the slides go on. The videos take turns: the memories video (3 minutes 20) and the staff Christmas celebration (1 minute, a version of the party film made for a wide TV screen). The page is drawn at the TV's own size, outside the 1920x1080 stage, so a video is as sharp as the TV allows.

**Switching it on, once per TV:** the videos are in this repository only as encrypted pieces (`assets/memories2`, `assets/partyfilm`), because the memories video shows the children and this repository is public; the key is in no file. With the TV on and showing the slides, open the phone remote (`control.html` with its key) and tap **▶ Memories video** or **▶ Party video**. The phone sends the key wrapped for that TV alone; the TV keeps it in its own browser, the video tapped plays, and from then on the video page is in that TV's slides without the phone.

**Playing a video now, from the phone:** **▶ Memories video** and **▶ Party video** each bring that video up on the TV at once, from the beginning. If the other video is on, it stops and the slides go on for the few seconds the TV needs to get the one tapped ready, then it comes up by itself. The same button while its video is on starts it again from the beginning. **■ Stop video** ends the video that is on. The phone says which video is on. After a video tapped on the phone, the videos go on taking turns in the slides as before. A TV that has not been given the key simply leaves the page out. Clearing the TV browser's data removes the key: tap once again.

**On the TV remote:** OK pauses and plays, Right or Left goes on to the other slides. A video plays with its music where the TV's browser allows sound to start by itself; where it does not, the video plays silently, and OK (a click, on a Fire TV stick) turns the sound on. `sound: false` in `films` plays them silently always. **■ Stop video** on the phone remote ends the one that is on.

Before its turn, a video's pieces are fetched (the browser keeps them, about 160 MB for both), opened with the key and put together in memory; only then does the page join the slides, so a slow connection only delays it. One video is in memory at a time. To add a video: encrypted pieces in a new folder under `assets/`, and a line in `films` (path, how many pieces, `v`). To take the page out, remove `"film"` from `slides`.

## Christmas look (on from Dec 1 to Jan 3)

From `christmas.from` to `christmas.to` in CONFIG (Dec 1 – Jan 3). It adds a pine garland with lights and hanging baubles, falling snow, snow on the cards, trees, Santa's sleigh, a "sleeps until Christmas" countdown and the Christmas stories in `holidayStories`. Each weekday design gets Christmas colours too: Tuesday becomes a red-and-green Christmas card, Thursday turns to Christmas pastels, and Friday turns from blue to Christmas red.

It also adds a **Merry Christmas** slide right after the welcome (20 seconds): the greeting in `christmas.message`, a bauble counting the sleeps until Christmas, the holiday dates from `dates`, and three of today's photos on a string of lights (the centre's own room photos until today's photos arrive).

In the Christmas season the **Holidays at Tiny Stars** page (25 seconds) takes the place of Weekly learning & themes: the December activities from the centre's festivities calendar as a two-week calendar (Dec 14 – 24), with the family "join us" days in gold, today outlined, finished days ticked off, the Dec 25 closure in red, and the Christmas Eve half day and holiday letters along the bottom. The chip at the top shows when it starts, then the next day families are invited. It always shows in the deep green look (`holidays.design`). Edit the days in `holidays` in CONFIG; Weekly learning comes back by itself after the season.

Set `on: false` to switch it all off. Add `?christmas=1` (or `?christmas=0`) to the address to see it with (or without) Christmas on any day.

## Editing (staff)

Open `index.html` in any text editor. Everything you can change is in the **CONFIG** section at the very top:

- **Menu:** add each day as `"YYYY-MM-DD": { morning: "...", lunch: "...", afternoon: "..." }`. Write `" / "` between two options to show a vegetarian option, and `" + "` before a side (for example `+ fruits`).
- **Closures:** add holidays and PD days to `closures`, with a `status` for the header chip. The "we reopen …" line is worked out automatically.
- **Stories:** add or change stories under `stories` (title, text, lesson and one of the six animals).
- **About Tiny Stars:** edit the intro, rooms, facts and photos under `about`.
- **Educators:** the `educators` list rotates automatically, one educator per day. Add or remove people when staff join or leave (first names only, because the page is public).
- **Learning:** each program has a theme, a short description and one activity per weekday under `week`.
- **Dates:** `highlight: true` marks closures, and `countdown: "..."` shows a big "days until" counter.

Sections marked `sample: true` show a small "Sample content" note on screen. Change them to `false` once you've written your own content.

Save the file (on GitHub: the pencil icon, then **Commit changes**). The TV checks for changes every 10 minutes and reloads by itself, so updates appear within about 10–20 minutes. It also starts fresh every day at 3 AM (or as soon as it can after that, if the TV was asleep), so the new day's photos, clips and children are ready before families arrive. The clock, greeting, date, weather, menu and children switch to the new day by themselves.

## Remote control

- **← / →**: previous / next slide
- **Select or Play/Pause**: pause or resume the rotation

Adding `?slide=2` to the address opens that slide first, and `?pause=1` starts the display paused, which helps while editing.

## Putting it on the TV

1. Host this folder on any web host, for example GitHub Pages.
2. On the Fire TV Stick, open the address in the Silk browser and switch it to full screen. A kiosk browser app also works.
3. On the Fire Stick, set **Settings → Display & Sounds → Screensaver → Start Time → Never**.
4. On the TCL Roku TV, go to **Settings → System → Power → Auto power savings** and turn off both options.

## Files

- `index.html`: the whole app (CONFIG at the top)
- `party.html`, `party-config.js`, `party-relay.js`, `control.html` and the `assets/party-…` files: the staff Christmas celebration slideshow (the TV page, its settings, the message relay and the phone remote), with its backgrounds, fairy lights, certificate border, seal and fonts (the fonts are open-source, under the SIL Open Font License)
- `assets/memories2/`, `assets/partyfilm/`: the videos of the video page, as encrypted pieces (see "The video page")
- `feed/Code.gs`: the Google Apps Script for daily photos, videos and food photos
- `tools/convert_clips.py` and `.github/workflows/tv-clips.yml`: the nightly converter that makes short clips (and, if switched on, still photos) from videos
- `tools/find_faces.py` and `tools/yunet.onnx`: the face finder that can tell the feed where the faces are in each photo, so the TV crops around them when it has to crop
- `tests/feed.test.js` and `tests/converter_test.py`: tests for the feed's rules (with a pretend Drive) and for the converter (with made-up videos)
- `assets/logo.webp`: the Tiny Stars logo
- `assets/sweater-day.jpg`: the knitted backdrop of the Ugly Sweater Day slide, drawn stitch by stitch by `tools/sweater_backdrop.py` (every square of its chart is one stitch)
- `assets/pajama-day.jpg`: the flannel backdrop of the Pajama Day slide, made by `tools/pajama_layers.py` (the print, the words and the moon, drawn in Chrome) and then `tools/pajama_compose.py` (the brushed cloth, the ink, the puff print and the light)
- `assets/review-qr.svg`: QR code that opens the Google review page
- `assets/photos/`: classroom photos
