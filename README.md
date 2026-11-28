# Liner Notes

**Live at https://jakelandy.github.io/liner-notes/**

A record shelf where each album is the whole object, not just a cover thumbnail:

- **Sleeve**: a 3D jacket. Click to turn it over to the back cover, or drag to tilt it.
- **Liner notes**: the booklet or insert, opened like a book with pages that turn (one page at a time on phones, or when scans are full spreads).
- **Record**: slide the vinyl or CD out of the jacket and spin it. It shows the real label or disc scan when there is one.
- **All scans**: every image, with a zoomable full-resolution viewer (scroll, pinch, drag).

## Where the scans come from

- **Find scans online** searches [MusicBrainz](https://musicbrainz.org) and the [Cover Art Archive](https://coverartarchive.org). Collectors there upload scans of their copies tagged *Front*, *Back*, *Booklet*, *Medium* (the disc) and so on, and each pressing has its own set. The search checks every pressing and lists the ones with a back cover or liner notes first.
- **Upload my own scans** takes photos or scans of records you own: front, back, notes pages in order, and the disc.

Your shelf is saved in your browser (IndexedDB). A sample record, *Night Ferry* by The Paper Lanterns (made up, with original artwork), is added on first run.

## Follow Spotify

Connect Spotify and the shelf opens whatever album you're playing, on any device, and follows you from album to album. The record view spins while the music plays and stops when you pause.

Each album is matched to its exact release by barcode (Spotify's UPC, looked up on MusicBrainz), so you get that release's own back cover and booklet. When the barcode isn't on MusicBrainz, it falls back to searching by title and artist. When nobody has scanned the release, you get Spotify's cover until you add scans. Albums are saved to your shelf the first time they play.

Setup, once (the app walks you through it from the **Connect Spotify** button):

1. Create an app in the [Spotify developer dashboard](https://developer.spotify.com/dashboard), with **Web API** ticked.
2. Add the page's address as a Redirect URI: `https://jakelandy.github.io/liner-notes/` for the live site, and `http://127.0.0.1:8000/` if you also run it on your computer (Spotify doesn't accept `localhost`).
3. Paste the app's Client ID into Liner Notes and sign in.

Sign-in uses Spotify's browser-only flow (PKCE), so there's no client secret and no server. The app only asks to see what's playing, and the sign-in is kept in this browser.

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
