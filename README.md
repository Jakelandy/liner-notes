# Liner Notes

A record shelf where each album is the whole object, not just a cover thumbnail:

- **Sleeve**: a 3D jacket. Click to turn it over to the back cover, or drag to tilt it.
- **Liner notes**: the booklet or insert, opened like a book with pages that turn (one page at a time on phones, or when scans are full spreads).
- **Record**: slide the vinyl or CD out of the jacket and spin it. It shows the real label or disc scan when there is one.
- **All scans**: every image, with a zoomable full-resolution viewer (scroll, pinch, drag).

## Where the scans come from

- **Find scans online** searches [MusicBrainz](https://musicbrainz.org) and the [Cover Art Archive](https://coverartarchive.org). Collectors there upload scans of their copies tagged *Front*, *Back*, *Booklet*, *Medium* (the disc) and so on, and each pressing has its own set. The search checks every pressing and lists the ones with a back cover or liner notes first.
- **Upload my own scans** takes photos or scans of records you own: front, back, notes pages in order, and the disc.

Your shelf is saved in your browser (IndexedDB). A sample record, *Night Ferry* by The Paper Lanterns (made up, with original artwork), is added on first run.

## Running it

No build step and no dependencies. Serve the folder with any static server:

```sh
cd liner-notes
python3 -m http.server 8000
# open http://localhost:8000
```

It also works on GitHub Pages or any static host.

## Keyboard

- Sleeve: <kbd>Enter</kbd> or <kbd>Space</kbd> turns it over
- Liner notes: <kbd>←</kbd> <kbd>→</kbd> turn pages
- Zoom viewer: <kbd>←</kbd> <kbd>→</kbd> next and previous scan, <kbd>Esc</kbd> closes it
