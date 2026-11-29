# Liner Notes: notes for Claude

A static web app that shows records as physical objects in 3D: front and back, liner notes, and the disc. Live at https://jakelandy.github.io/liner-notes/. The owner (Jake) mostly works from his phone, so explain changes in plain words and say what he'll see.

## Shape of the project

- No build step, no dependencies, no framework: `index.html`, `app.js`, `styles.css`, `demo.js` (the made-up sample record *Night Ferry* by The Paper Lanterns, original SVG artwork) and `fonts/` (Fraunces and Inter, SIL OFL). Keep it that way unless asked.
- `app.js` is one IIFE, in sections: storage (IndexedDB `liner-notes`, store `albums`), routing (`#/album/<id>/<mode>`, modes `sleeve` and `all`; old `notes` and `record` links still work), shelf, the 3D object view (`renderObject`), the reader (`openReader`), the scan viewer (lightbox), add/edit dialog and search, Spotify, About & privacy.
- An album record: `{ id, title, artist, year, format: 'vinyl'|'cd'|'cassette', source, mbid?, spotifyAlbumId?, editionsChecked?, edited?, images: [{ type: 'front'|'back'|'notes'|'tray'|'disc'|'other', src | blob, full?, thumb?, comment? }] }`. Records from Spotify have ids `sp-<spotify album id>`.

## Running and testing

- Serve locally with `python3 -m http.server 8000 --bind 127.0.0.1` and open http://127.0.0.1:8000 (Spotify rejects `localhost` redirect addresses).
- Chromium and Playwright are preinstalled in cloud sessions (`require('playwright')`; don't reinstall). Fake Spotify with `page.route`. In the "Liner Notes" cloud environment MusicBrainz, the Cover Art Archive, archive.org and the live site are reachable; launch Chromium with `{ proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1' } }` to use them.
- Check new UI at phone width (390px and 322px): `document.documentElement.scrollWidth` must equal the viewport width.

## Publishing

- Every push to `main` publishes to GitHub Pages (`.github/workflows/pages.yml`). Check the run in the repo's Actions.
- The workflow rewrites `app.js`, `demo.js` and `styles.css` in `index.html` to `?v=<commit>` addresses. Without that, phones cached for up to 10 minutes paired a new page with old code and showed a blank page. Keep new scripts or stylesheets in that step.

## Installable app

- `manifest.webmanifest`, `icons/` and the offline helper `sw.js` make the site installable (Chrome/Edge install, Safari Add to Dock, iPhone Add to Home Screen). `sw.js` handles only this site's own files: the page is network-first, everything else is served from the saved copy and refreshed in the background. A new top-level file the app needs offline goes in `SHELL` in `sw.js` and in the workflow's copy step.

## Things that bit before

- **MusicBrainz allows about one request a second.** Every MusicBrainz call goes through `mbJson()`, a paced queue with retries. A refused request used to look like "no results".
- **Editions:** list an album's editions with the release-group browse (`release?release-group=…`), not a title search, which misses spellings such as "Something / Anything?". The browse also gives each edition's scan count and back-cover flag. Spotify's digital editions usually have only a front cover, so matching goes on to other editions, preferring ones with liner notes (`richness()`), then a back cover.
- **Cover Art Archive listings** redirect through archive.org storage servers. `scansFor()` falls back to the direct `/front` and `/back` image links when a listing can't load, and marks the result `partial`. Never claim "no liner notes" when a listing was partial.
- **3D layering:** inside `preserve-3d` objects, keep layers well apart in depth and keep edge panels from touching the covers, or Chromium draws slivers of inner parts through the cover. Parts that are inside (inner sleeve, record, booklet) are hidden until taken out.
- **Spotify:** PKCE sign-in, no secret. The app's Client ID is public by design and built in as `SPOTIFY_CLIENT_ID`. The Spotify app is in development mode, so only accounts added in its dashboard can sign in. Redirect URIs: `https://jakelandy.github.io/liner-notes/` and `http://127.0.0.1:8000/`.

## Promises to keep

- No server, accounts, analytics, ads or cookies; everything stays in the browser. If a change adds a service the site contacts, update the About & privacy dialog in `index.html`, and its "Last updated" date.
- Credit the Cover Art Archive, MusicBrainz and Spotify, as the footer does.
- Never commit keys or secrets.

## The owner's profile

The README of [Jakelandy/JakeLandy](https://github.com/Jakelandy/JakeLandy) (his GitHub profile) has a Liner Notes section with screenshots in `screenshots/liner-notes-*.png`: his real shelf, plus 3D views of the sample record. Retake them when the app's look changes noticeably, and change it through a pull request.
