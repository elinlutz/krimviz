# krimviz

A minimal visual explorer for official Swedish crime statistics. It renders a
**Plotly treemap** — `year → crime category → investigation stage`:

- **Category tile** — area = number of reported crimes (*anmälda brott*),
  filled by the clearance rate (*lagföringsbeslut ÷ anmälda brott*).
- **Drill-down** — click a category to zoom into its four mutually exclusive
  investigation-stage sub-rectangles; the breadcrumb zooms back out.
- **Year selector** — pick any year from 2016 to 2025.

The aggregate row *Samtliga brottskategorier* is excluded from the treemap, as
it is just the sum of every category.

No backend — the data is baked into a static build, so it deploys as plain
files to GitHub Pages, Vercel, or anywhere.

## The data

Source: **Brå** (Brottsförebyggande rådet) —
[handlagda brott](https://www.bra.se/statistik/kriminalstatistik/handlagda-brott.html),
2016–2025. `src/data/brott-utredningsfaser-2016-2025.json` holds one record
per year × crime category.

### Investigation stages

The four stages are *mutually exclusive* — derived so they sum to reported
crimes, rather than the raw cumulative figures (which overlap):

| Stage | Formula |
|---|---|
| Ej registrerade med skälig brottsmisstanke | reported − registered with reasonable suspicion |
| Registrerade men ej slutredovisade | registered − reported to prosecutor |
| Slutredovisade men ej lagförda | reported to prosecutor − prosecution decision |
| Lagföringsbeslut | prosecution decision |

A category is drillable only when its four stages are *additive* — all known
and non-negative, so `branchvalues:"total"` holds. Two data caveats break that
and are handled in the UI:

- **2025** has no HR/T2 data — its categories show as flat tiles with a note,
  no drill-down.
- For some categories (narcotics, other special-law offences) more crimes are
  *registered with reasonable suspicion* than were reported, making *Ej
  registrerade* negative. Those categories stay flat (not drillable); the real
  figures appear in the tooltip and a footnote.

## Develop

Requires Node 22 (`.nvmrc` is provided — `nvm use`).

```bash
npm install
npm run dev      # local dev server
npm run build    # type-check + production build to dist/
npm run preview  # serve the production build
```

## Project layout

```
src/
  main.ts                              entry: layout, controls, data shaping
  treemap.ts                           Plotly treemap renderer (figure builder)
  barchart.ts                          Plotly bar chart — reported vs. investigations
  style.css
  data/
    brott-utredningsfaser-2016-2025.json   Brå data, trimmed to what the app uses
```

The year and view are kept in the URL query (`?ar=2024&vy=category`), so a
specific view can be shared.

Rendering uses [Plotly.js](https://plotly.com/javascript/treemaps/)
(`plotly.js-dist-min`), which is large — the production bundle is ~1.5 MB
gzipped.

## Deploy

- **Vercel** — import the repo; it builds with `npm run build` and serves `dist/`.
- **GitHub Pages** — `.github/workflows/deploy.yml` builds and publishes on push
  to `main` (enable Pages → "GitHub Actions" in repo settings).

The Vite `base` is relative (`./`), so the same build works at a domain root
or under a sub-path.

## Sources

- Crime statistics: [Brottsförebyggande rådet (Brå)](https://www.bra.se).
