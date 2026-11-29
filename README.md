# Liner Notes

**Live at https://jakelandy.github.io/liner-notes/**

A record shelf where each album is the whole object, not just a cover thumbnail:

- **Case & disc** (CDs and tapes): a 3D jewel case. Drag to tilt it, turn it over for the back inlay and spines, open the clear lid with the booklet inside, and lift the disc off the tray and spin it.
- **Sleeve & record** (vinyl): pull the inner sleeve out and turn it over (it's printed with the liner notes when there are scans of them), slide the record out and spin it, or turn the sleeve over for the back.
- **Liner notes**: take a CD's booklet out of the lid, or pull out a record's inner sleeve, then tap it to pick it up. It fills the screen: swipe or tap the edges to turn pages (two at a time on wide screens, one at a time on phones), pinch or double-tap to zoom, swipe down to put it back.
- **All scans**: every image, in a full-resolution viewer with zoom buttons and **Fit width** for reading a page top to bottom.

Missing scans are drawn: a disc with the cover as its label, a plain paper inner sleeve.

## Where the scans come from

- **Find scans online** searches [MusicBrainz](https://musicbrainz.org) and the [Cover Art Archive](https://coverartarchive.org). Collectors there upload scans of their copies tagged *Front*, *Back*, *Booklet*, *Medium* (the disc) and so on, and each pressing has its own set. The search looks at every edition of the album and lists the ones with liner notes first, then the ones with a back cover.
- **Upload my own scans** takes photos or scans of records you own: front, back, notes pages in order, and the disc.

Your shelf is saved in your browser (IndexedDB). A sample record, *Night Ferry* by The Paper Lanterns (made up, with original artwork), is added on first run.

## Follow Spotify

Connect Spotify and the shelf opens whatever album you're playing, on any device, and follows you from album to album. The record view spins while the music plays and stops when you pause.

Each album is matched by barcode (Spotify's UPC, looked up on MusicBrainz), falling back to title and artist. When that edition has no liner notes scanned, which is common for the digital editions Spotify streams, the app looks through the album's other editions for one that does, then for one with a back cover. When nobody has scanned any edition, you get Spotify's cover until you add scans. **Other editions** on an album's page lets you pick a different edition yourself. Albums are saved to your shelf the first time they play.

On the live site, tap **Spotify** in the top bar and approve. The app's Spotify Client ID is built in (it's public by design), and its Redirect URIs are `https://jakelandy.github.io/liner-notes/` and `http://127.0.0.1:8000/`. While the Spotify app is in development mode, only accounts added to it in the [Spotify developer dashboard](https://developer.spotify.com/dashboard) (under **User Management**) can sign in.

To run your own copy with your own Spotify app, create an app in the dashboard with **Web API** ticked, add your page's address as a Redirect URI (Spotify doesn't accept `localhost`, so locally use `http://127.0.0.1:8000/`), and put its Client ID in `SPOTIFY_CLIENT_ID` at the top of the Spotify section in `app.js`.

Sign-in uses Spotify's browser-only flow (PKCE), so there's no client secret and no server. The app only asks to see what's playing, and the sign-in is kept in this browser.

## Install it as an app

Liner Notes installs like a desktop or phone app, with its own window and icon, and opens offline:

- **Chrome or Edge** (Mac, Windows, Linux, Android): **Install the app** in the footer, or the install icon in the address bar.
- **Safari on a Mac**: **File → Add to Dock**.
- **iPhone and iPad**: **Share → Add to Home Screen**.

It's the same site underneath (`manifest.webmanifest`, `sw.js`, `icons/`), so it updates itself whenever the site does.

## Privacy

There's no server, no accounts, no analytics and no cookies. The shelf, uploaded scans and Spotify sign-in stay in the visitor's browser, and **About & privacy** in the footer explains this and has a **Clear my data** button. The site contacts Spotify (only once connected), MusicBrainz, the Cover Art Archive and the Internet Archive. The fonts (Fraunces and Inter, SIL Open Font License, see `fonts/LICENSE.txt`) are served from the site itself.

## Running it

No build step and no dependencies. Every push to `main` publishes the site to GitHub Pages (see `.github/workflows/pages.yml`).

To run it on your computer, serve the folder with any static server:

```sh
python3 -m http.server 8000
# open http://127.0.0.1:8000
```

## Keyboard

- Sleeve: <kbd>Enter</kbd> or <kbd>Space</kbd> turns it over
- Liner notes: <kbd>←</kbd> <kbd>→</kbd> turn pages
- Zoom viewer: <kbd>←</kbd> <kbd>→</kbd> next and previous scan, <kbd>Esc</kbd> closes it
