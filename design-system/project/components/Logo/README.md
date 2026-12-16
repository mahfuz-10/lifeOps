# Logo

How to place the LIFEOPS Orbit mark and rail wordmark: which file goes on which ground, at what size, and what never to do.

## What the consumer provides

Nothing but a ground. Use the SVG files in the **Logos** asset group as `<img>`, with `alt="LIFEOPS"`. Or inline the geometry when the logo must follow the theme:

- route `M13 13V29a22 22 0 0 0 22 22H51`
- station `M35 13H41a10 10 0 0 1 10 10V29a10 10 0 0 1-10 10H35a10 10 0 0 1-10-10V23a10 10 0 0 1 10-10Z`
- signal dot at (38, 26), r 4.6

Draw both paths with stroke 6, round caps and joins, `stroke: var(--ink)`, and fill the dot with `var(--volt)`. Use the 64-unit grid (visual box 10–54). In Paper, give the dot a 2-unit `ink` stroke.

## Which file

| Ground | Lockup | Mark |
| --- | --- | --- |
| `canvas`/`abyss`, Night | `lifeops-lockup-night.svg` | `lifeops-mark-night.svg` |
| `canvas`/`paper`, Paper | `lifeops-lockup-paper.svg` | `lifeops-mark-paper.svg` |
| One ink only | `lifeops-lockup-mono-ink.svg` / `-mono-snow.svg` | `lifeops-mark-mono-ink.svg` / `-mono-snow.svg` |
| Home screen, store | — | `lifeops-app-icon-night.svg`, launch: `lifeops-app-icon-volt.svg` |
| Browser tab | — | `lifeops-favicon.svg` |

## Do

- Keep clear space equal to the station's width on every side.
- Keep the lockup at 112px wide or more, and the mark at 20px or more. Below 20px use the favicon file.
- Put the app header lockup at 24–28px tall, left-aligned, with `space-5` to the first nav item.
- Set the Bangla name লাইফঅপস as live text in `bangla` (weight 560, font-stretch 112%) beside the mark.

## Don't

- Recolour the signal dot. It is `volt`, or the line ink in mono.
- Type LIFEOPS in a typeface in place of the drawn wordmark.
- Add glow, gradient, outline or shadow to the logo. `glow-volt` is for UI, not the mark.
- Stretch, condense, rotate or re-space the letters.
- Place the Night files on Paper, or volt without its ink ring on a light ground.
