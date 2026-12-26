![Piece of Me: Your photos, in pieces. Put them back together.](public/assets/img/og-image.jpg)

# Piece of Me

> **Your photos, in pieces. Put them back together.**

[![Play Piece of Me](play-the-game.svg)](https://piece-of-me.games.trovster.com/)
<br>
[Find out more](https://games.trovster.com/piece-of-me/)

A jigsaw made from any photo you like. Choose one of yours, or borrow one of the four that come with it, and tip the pieces out onto the table. Your photos never leave your device.

You choose how long you've got, and how hard it should be:

| Level | Pieces |
| --- | --- |
| Tea Break | 6 |
| Rainy Afternoon | 20 |
| Cancel Your Plans | 190 to 210, whichever suits the shape of the photo |

| Mode | |
| --- | --- |
| Easy | Every piece is face up and the right way round, with space between them |
| Medium | A pile, with about a third of the pieces face down |
| Hard | The same pile, with every piece turned to a random angle as well |

Pieces click in only when they're really close. If you put one nearly in the right place, it just stays there, and nothing tells you. The missing click is the only hint.

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Choose a piece | Touch it | Point at it | Tab |
| Move it | Drag | Drag | Enter to pick up or put down, arrow keys (with Shift to go further) |
| Turn it over | Tap | Click | Enter |
| Rotate it, in Hard | Tap for a quarter turn, or hold it and twist with a second finger | Click for a quarter turn, or scroll while holding it | R |
| Zoom | Pinch | Scroll | `+`, `-` and `0` |
| Move around the table | Drag the table, or two fingers | Drag the table | Arrow keys |
| Mute | Button | Button | M |

There's no Save button, because every move is saved. Leave a puzzle whenever you like and it goes on the shelf. On an iPhone or iPad, add the game to your Home Screen first: Safari clears the saved puzzles of any site you haven't visited for a week.

## Development

Use Node 24 (`.nvmrc`). Run `npm ci`, then `npm run dev`. `npm test` checks the cut, the deal, the clicking in and the weight of the pieces. `npm run build` type-checks and builds `dist/`.

Add these to the URL to go straight to a puzzle:

- `?photo=1` to `4` picks one of the samples.
- `?level=6|20|200` and `?mode=easy|medium|hard` pick the puzzle.
- `?seed=7` gives the same cut and deal every time.
- `?placed=0.9` starts with 90% of the pieces in place.

`window.game` and `window.ui` are available in development.

## How it works

It's drawn with Canvas 2D, without a game engine. Everything lying still is kept as one picture, and only the pieces on the move are drawn afresh.

The cut is a function, not data: the same seed always gives the same pieces. A saved puzzle is the photo, a seed, and where and how each piece lies.

- `src/sim/`: the cut (`Cut.ts`), the table (`Table.ts`) and how a held piece moves (`Weight.ts`). It never touches the screen, so tests can run it.
- `src/game/`: cutting the photo into pieces (`Pieces.ts`), the table on the screen (`Game.ts`), fingers, mouse and keys (`Input.ts`), and the synthesised sound.
- `src/Haptics.ts`: vibration on Android and iPhones, shared with the other games. The patterns are `FEEL` in `src/game/Game.ts`. An iPhone only vibrates when a finger on the screen moves, however slightly, or lifts after a short press, so a piece that you drag home clicks in without it.
- `src/photo.ts`, `src/store.ts` and `src/ui.ts`: opening photos, saving puzzles in IndexedDB, and the screens.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and deploys the game on every push to `main`. Set the repository's Pages source to **GitHub Actions**. It gets the public URL and base path from GitHub, so it works at a repository path and at a custom domain. To build for a particular URL by hand:

```sh
VITE_SITE_URL=https://example.com/piece-of-me/ npm run build -- --base=/piece-of-me/
```

The build also emits `sw.js`, which stores the whole game so that it plays offline after the first visit (on https or localhost).

## Assets

The icons, logo, social card and sample photos are described in [docs/artwork.md](docs/artwork.md). The lettering is [Caprasimo](https://fonts.google.com/specimen/Caprasimo) (SIL Open Font License).
