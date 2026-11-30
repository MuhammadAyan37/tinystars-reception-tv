# Tiny Stars Reception TV

A full-screen 1920×1080 welcome display for the Tiny Stars Daycare & OSC reception TV. Five slides rotate every 15 seconds:

1. **Welcome & live dashboard**: greeting, parent reminders, classroom photo, live clock, Grande Prairie weather, opening hours, Google review QR code
2. **Today's menu**: breakfast, lunch and evening snack for the day, with a nut-free badge (November & December 2026 menus are already entered)
3. **Classroom moments**: a 3-photo collage with captions
4. **Weekly learning & themes**: Infant & Toddler, Preschool & Pre-K and OSC
5. **Upcoming dates & educator of the day**: a different educator every day, from the Lillio staff list

The display handles weekends, the time after closing and holiday closures by itself. Weather comes from Open-Meteo (no account or key needed) and refreshes every 15 minutes.

## Editing (staff)

Open `index.html` in any text editor. Everything you can change is in the **CONFIG** section at the very top:

- **Menu:** add each day as `"YYYY-MM-DD": { morning: "...", lunch: "...", afternoon: "..." }`. Write `" / "` between two options to show a second choice (for example, a vegetarian option).
- **Closures:** add holidays and PD days to `closures`.
- **Photos:** save new photos (for example, today's Lillio photos) into `assets/photos/`, then change the file names under `moments`. Only show photos of children whose families have agreed to it.
- **Educators:** the `educators` list rotates automatically, one educator per day. Add or remove people when staff join or leave (first names only, because the page is public). You can give anyone an optional `photo`, `quote` or `since` line.
- **Learning themes and upcoming dates:** edit the text. Sections marked `sample: true` show a small "Sample content" note on screen. Change them to `false` once you've written your own content.

Save the file and upload it again to wherever the display is hosted. The TV reloads itself every day at 3 AM, or you can reload it by hand.

## Remote control

- **← / →**: previous / next slide
- **Select or Play/Pause**: pause or resume the rotation

Adding `?slide=2` to the address opens that slide first, and `?pause=1` starts the display paused, which helps while editing.

## Putting it on the TV

1. Host this folder on any web host, for example GitHub Pages (upload it to a public repository and turn on Pages) or Netlify Drop (drag the folder onto app.netlify.com/drop).
2. On the Fire TV Stick, open the address in the Silk browser and switch it to full screen. A kiosk browser app also works.
3. On the Fire Stick, set **Settings → Display & Sounds → Screensaver → Start Time → Never**.
4. On the TCL Roku TV, go to **Settings → System → Power → Auto power savings** and turn off both options.

## Files

- `index.html`: the whole app (CONFIG at the top)
- `assets/logo.webp`: the Tiny Stars logo
- `assets/review-qr.svg`: QR code that opens the Google review page
- `assets/photos/`: classroom photos
