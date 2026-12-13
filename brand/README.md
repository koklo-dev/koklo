# Koklo brand

The Koklo logo, colours, typography and motion, frozen as version 1 (December 2026).
The one-page visual guide is in [`guidelines/koklo-brand-guidelines.png`](guidelines/koklo-brand-guidelines.png)
(also as [PDF](guidelines/koklo-brand-guidelines.pdf)).

> The Koklo name and logo are trademarks: see [TRADEMARKS.md](../TRADEMARKS.md). The fonts in `fonts/` are under the
> SIL Open Font License 1.1. Nothing in this folder is covered by the code licence.

## The idea

Every tool of a project, brought together in one system. Koklo puts the project in order, with the client: what gets
approved becomes a version, and that version is what ships.

The K is made of tiles, like the apps of an OS. On the left, three tiles have already merged into one bar: separate
tools turned into one system. On the right, the tiles are still free: work in progress. The **coral tile** is the last
one to fall into place (what's arriving, the action, the new). It always stays top right.

Koklo means "chicken" in Ewe. The name links Togo and France, where the rooster is a national symbol.

## Files

| Folder | Content |
|---|---|
| `logo/svg/` | Masters: `horizontal`, `stacked`, `symbol`, `wordmark`, `app-icon`, `avatar`, in `color` (light backgrounds), `dark` (night backgrounds), `white`, `black` and `violet` |
| `logo/png/` | The same files as transparent PNGs (1200 px wide for lockups, 1024 px for symbols and icons) |
| `icons/web/` | `favicon.svg`, `favicon.ico` (16/32/48), `apple-touch-icon.png`, `icon-192.png`, `icon-512.png` |
| `motion/` | `koklo-logo-reveal.mp4`, the 5-second logo reveal (1080 × 1080) |
| `fonts/` | Instrument Sans and JetBrains Mono variable fonts, with their licences |
| `tokens.css` | Brand colours and font stacks as CSS custom properties |

Use the files; never retype the name in a font or rebuild a lockup.

## Versions

- **Horizontal** by default: `koklo-horizontal-color.svg` on light backgrounds, `koklo-horizontal-dark.svg` on night.
- **Stacked** for square formats.
- **Symbol** and **app icon** for the app, the favicon and avatars.
- **One colour** (white, black, violet) only when print or the medium requires it.

## Clear space and minimum size

- Clear space: the width of one tile (56 units on the 192-unit symbol) on all four sides.
- Minimum size: horizontal logo 96 px wide (25 mm in print); symbol 16 px (6 mm).
- Locked proportions: the gap between symbol and name is one tile; the name is 74% of the symbol's height.

## Colour

| Name | HEX | Use | Contrast |
|---|---|---|---|
| Royal violet | `#4A2BB8` | Primary: symbol, buttons, links | White on it 9.0:1 |
| Coral | `#FF5B3A` | Accent only: the tile, a badge, a detail. Under 5% of any surface | Never for text on white (3.1:1) |
| Night | `#16112B` | Text, the name, dark backgrounds | On white 18.3:1 |
| Lavender | `#F4F1FB` | Page and light visual backgrounds | Night on it 16.4:1 |
| White | `#FFFFFF` | Raised surfaces, cards | |
| Light violet | `#A594F9` | Text and links in dark mode, instead of royal violet | On night 7.1:1 |

Suggested balance: lots of lavender and white, night for text, violet for action, coral as a spark. No gradients.

## Typography

Both families are free and open (SIL OFL 1.1), and are the defaults of the Koklo interface.

- **Instrument Sans**: headings in SemiBold (600) with −2% tracking, body in Regular (400) with 1.5 line height. The
  "koklo" name in the logo is Instrument Sans SemiBold, −1% tracking, outlined.
- **JetBrains Mono**: version numbers, labels, code snippets, small captions. Never for a heading.

In the web app they come from `@fontsource/instrument-sans` and `@fontsource/jetbrains-mono`; the `.ttf` files here
are for design tools.

## Motion

1. **Arrive**: scattered tiles, like separate tools, glide into the grid with a slight overshoot (0.14 s stagger).
2. **Fall into place**: they turn violet as they land; the coral tile arrives last.
3. **Merge**: the left column becomes one bar, then the name appears. About 3.5 s, then the logo holds.

## Don'ts

Don't stretch, rotate or rearrange the tiles. Don't move the coral tile. No shadows, outlines, gradients or effects.
No colours outside the palette. No logo on a busy photo without a solid backing.
