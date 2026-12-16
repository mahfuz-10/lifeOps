LIFEOPS turns any notice, PDF, screenshot or spoken problem into a verified, personalized action plan. It checks the plan against the person's own documents and against what people actually met at the office. The brand promise is **Know before you go** (অফিসে যাওয়ার আগেই জানুন): calm, exact, protective, one step ahead. Futuristic here means precise and luminous, never sci-fi chrome. Night is the primary theme; Paper is for daylight reading.

## Brand idea

Every government, university or hospital process is a **route**. The person is the **station** it has to reach. LIFEOPS bends the route around the person, using three sources: the official rules, their own documents, and the community's real experience. The volt **signal** marks the one thing that matters now.

- Show the route: a plan is always a sequence of stations (see Pathline), never a wall of text.
- Show the source: every claim carries a trust tier (Official, Community, AI estimate).
- Show the fix with the problem: a warning without a next step is not shipped.

## Logo

The mark is called **Orbit**: a route (the L) bends around a station (the O) that holds the volt signal dot. It reads as an LO monogram, and as a route meeting a person. One pen draws everything: the mark and every letter of the rail wordmark use a 6-unit stroke with round caps, 10-unit corners and a 22-unit route bend. The route bend and the station corner share one centre.

- Files live in the **Logos** asset group. Use `lifeops-lockup-night.svg` on `canvas`/`abyss` in Night and `lifeops-lockup-paper.svg` on `canvas`/`paper` in Paper. On Paper the volt dot keeps its thin ink ring.
- Use the mono files (`-mono-ink`, `-mono-snow`) when only one ink is available: stamps, print, fax, embossing.
- Use `lifeops-app-icon-night.svg` as the default app icon and `lifeops-app-icon-volt.svg` for launch moments and stores. Below 20px use `lifeops-favicon.svg`; it has a heavier pen.
- Clear space on every side is the station's width. Minimum sizes: lockup 112px wide, mark 20px.
- The Bangla name is **লাইফঅপস**, set live in `bangla` at weight 560 and font-stretch 112%, beside the mark. Never draw it as an image.
- Never recolour the signal, never type LIFEOPS in a font in place of the wordmark, never add glow, gradient or outline to the logo, never stretch or rotate it.

## Content fundamentals

Write Bangla first, the way people actually speak at the counter. Keep the English words people already use: document, deadline, fee, form, unit, NID, SSC.

- Address the reader as **আপনি**. Short sentences. One idea per line.
- Put the problem and the fix together: “SSC certificate-এ নাম ‘Md. Rafi’, NID-তে ‘Mohammad Rafi’। আবেদনের আগে সংশোধন করুন — process এখানে।”
- Never scare. Say what can still be done: “এখনও ৬ দিন আছে।”, not “আপনি deadline মিস করবেন!”
- Never claim certainty the data does not have. Each sentence about a rule shows its tier tag.
- Numbers: in the Bangla UI use Bangla digits for counts, days, dates and money (৳ ১,২৫০, ৬ দিন). Keep reference and roll numbers in Latin digits, set in `data`.
- English UI copy is sentence case, verb first on buttons (“Upload notice”, “Check my documents”). Bangla buttons are verb-led too (“Notice upload করুন”).
- No emoji, no exclamation marks, no “AI magic” language. The product is a careful clerk, not a wizard.

## Trust tiers

Trust is the product. Every step, requirement, fee and timing in a plan carries exactly one tier tag.

| Tier | Tokens | Rule |
| --- | --- | --- |
| Official | `official` on `official-tint`, solid 1px border in `official` | Always shows the source link and “last verified” date in `caption`. |
| Community | `community` on `community-tint`, solid border | Always shows how many people confirmed it (“৪২ জন নিশ্চিত করেছেন”). |
| AI estimate | `ai` on `ai-tint`, **dashed** 1px border | Always asks the person to check it. Never styled like the other two. |

Pair each tier with its icon and word; colour alone never carries the meaning.

## Color

- Build every screen from the surface ladder: `canvas` → `surface` → `surface-raised`; set wells (vault slots, the scan viewport) in `surface-sunken`. Inverse bands use `surface-inverse` with `ink-inverse`.
- Text: `ink` for primary, `ink-muted` for secondary, `ink-faint` only for timestamps and placeholders (not on `surface-sunken`). All pairs hold 4.5:1 in both themes.
- `volt` is a signal, not a decoration: at most one volt fill per view (the primary action or the current step), and roughly 5% of any screen. Text on volt is always `on-volt`. In Paper, volt never appears as text; use `volt-ink` (on `volt-tint` for chips).
- Status: `warning` means fixable (mismatch, missing document, deadline under 7 days); `danger` means stop (scam link, unofficial fee, fake notice). Put each on its `-tint` fill with its icon and the next step.
- Borders: `line` for hairlines and dividers, `line-strong` for every control edge (3:1).
- Focus: a 2px solid `focus` ring with a 2px offset on every interactive element. It is volt in Night and ink in Paper, at 3:1 or more on every surface.
- `abyss` and `paper` are brand constants for the app icon, social cards and print, whatever the theme.

## Typography

Load from Google Fonts: Anek Latin and Anek Bangla (wdth 75–125, wght 100–800), Geist and Geist Mono (wght 100–900).

- `display` (Anek Latin with Anek Bangla) is for `display-hero`, `display` and `headline` only. Set `font-stretch: 112%` (108% for `headline`). The two Anek scripts share one design, so mixed Bangla-English headlines stay in one voice.
- `sans` (Geist) sets Latin interface text: `title`, `body-lg`, `body`, `label`, `caption`.
- `bangla` (Anek Bangla) sets all Bangla text with the `bangla-*` styles. Keep Bangla body at line height 1.75 or more and headlines at about 1.45, so vowel signs never collide. Never letter-space Bangla. Mark Bangla runs with `lang="bn"`.
- `mono` (Geist Mono) sets money, dates, IDs and counts in `data` with `font-variant-numeric: tabular-nums`, and kickers in `eyebrow` (uppercase, Latin only).
- One `display-hero` per page. Pair a `headline` with an `eyebrow` above it on a matra rule.

## Signature devices

- **Matra rule.** Bangla letters hang from a headline stroke, the matra. LIFEOPS section heads do the same: a 1px `line` rule, an `eyebrow` just under it, then the `headline`. Use it for every section; do not box sections in cards just to separate them.
- **Pathline.** Draw every action plan as a transit line. Done stations are filled `volt`. The current station is a `volt` ring with `glow-volt`. Upcoming stations are hollow `line-strong` rings. Blocked stations are `danger` rings with the shield icon. Steps that can run together branch as parallel lines and rejoin. Bends use the logo's concentric geometry.
- **Scan line.** While a document is read, a 2px `volt` line sweeps the `surface-sunken` viewport top to bottom (1.6s, linear). Extracted fields then settle in one by one.
- **Dot grid.** Night hero and empty states may sit on a 24px dot grid drawn in `line`. Nowhere else.

## Layout, spacing, radius, elevation

- 4px base. Use `space-4` card padding on mobile and `space-5` on desktop, `space-7` between sections, `space-9` between landing bands.
- Running text stops at `width-reading`; the app shell stops at `width-app`.
- Controls are `control-h` (44px) tall: a thumb-sized target. Dense lists may use `control-h-sm`.
- Radius: `radius-pill` for buttons, chips and tier tags; `radius-md` for inputs and callouts; `radius-lg` for cards; `radius-xl` for dialogs, hero panels and the scan viewport.
- Elevation: resting cards use `shadow-1` plus a `line` border in Night; menus and dialogs use `shadow-2`; only the live element gets `glow-volt`.

## Motion

Motion explains progress and is never decoration. Durations are 120ms for hover and press, 200ms for enter and exit, and 320ms for a step advancing on the Pathline. Easing is `cubic-bezier(.2,.8,.2,1)`. Nothing bounces. Under `prefers-reduced-motion`, swap all movement for opacity fades and stop the scan line.

## Iconography

Use Lucide outline icons at 1.75px stroke with round caps and joins, 20px in controls and 24px in headers. This matches the logo's pen. No icon set came with the concept, so Lucide is a chosen substitute. Fixed meanings:

- Official: `landmark`
- Community: `users`
- AI estimate: `circle-dashed`
- Warning: `triangle-alert`
- Scam Shield: `shield-alert`
- Verified or done: `circle-check`
- Document: `file-text`
- Vault: `vault`
- Deadline: `calendar-clock`
- Fee: `banknote`
- Voice: `mic`

Icons take the colour of the text beside them. Never use emoji as icons.

## Accessibility

Every text pair in this system was checked at 4.5:1 or more, and borders and the focus ring at 3:1, in Night and Paper. Status and tier always carry a word and an icon. Touch targets are at least 44px. The UI works by voice and at 200% zoom. It is light enough for slow connections: system fallbacks in every font stack, and no image needed to understand a screen.
