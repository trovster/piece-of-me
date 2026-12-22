# Artwork

**Piece of Me** uses the tagline **Your photos, in pieces. Put them back together.** The felt is `#5b3a52`, the cream `#fff1dc` and the honey `#ffbd4a`. The felt was chosen by measuring: at most 1% of any sample photo is close enough to it to blend in.

- **Logo and icon:** `scripts/logo.py` (needs `fonttools`) sets the lettering in [Caprasimo](https://fonts.google.com/specimen/Caprasimo) (SIL Open Font License) as outlines, with a jigsaw piece for the dot of the i. It writes `brand/logo.svg` and `brand/icon.svg`, which is that piece alone.
- **Icons, `logo.webp` and the social card:** start `npm run dev`, then run `npm run artwork`. It needs ImageMagick, and Chrome or Playwright's Chromium. The card is the running game, set up by `scripts/card.js`. If the dev server isn't at `http://127.0.0.1:5173/`, pass its address to `node scripts/artwork.mjs`.
- **Launch images:** `scripts/startup-images.py` (needs Pillow) draws the logo on the felt's colour, matching the loading screen in `index.html`, and prints the `<link>` tags for it. They aren't committed: the workflow makes them.
- **Sample photos:** `npm run samples` makes them from the originals in `concepts/` (not committed). It converts them to sRGB, then strips everything but the picture, because two of the originals hold the place they were taken. A test checks that nothing else is left in the files.

Piccadilly Circus is a sample photo only. Keep it out of the logo, icons and social card, because the Underground roundel is a trade mark.

The table, the pieces and their shadows are drawn in code, and all the sound is synthesised.
