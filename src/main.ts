import "./style.css";
import dataset from "./data/brott-utredningsfaser-2016-2025.json";
import {
  renderTreemap,
  type CategoryDatum,
  type Stage,
  type TreemapMode,
} from "./treemap";
import { renderBarChart, type BarCategory } from "./barchart";

/** One investigation-stage entry within a record. */
interface FasEntry {
  fas: string;
  antal: number | null;
}

interface SubcategoryRecord {
  ar: number;
  brottskategori: string;
  anmalda_brott?: number | null;
  registrerade_brott_med_skalig_brottsmisstanke: number | null;
  beslut_om_slutredovisning: number | null;
  lagforingsbeslut: number | null;
}

/** One record of the Brå master table — year × crime category. */
interface CrimeRecord {
  ar: number;
  brottskategori: string;
  anmalda_brott: number;
  lagforingsbeslut: number | null;
  utredningsfaser_for_treemap: FasEntry[];
  underkategorier?: SubcategoryRecord[];
}

interface Dataset {
  records: CrimeRecord[];
}

const records = (dataset as Dataset).records;

/** Aggregate row excluded from the treemap — it is the sum of all categories. */
const TOTAL_ROW = "Samtliga brottskategorier";

// Display names for the investigation stages. Brå's first stage is shown with
// a shorter user-facing label.
const STAGE_RENAME: Record<string, string> = {
  "Ej registrerade med skälig brottsmisstanke": "Avskrivet",
  "Registrerade men ej slutredovisade": "Utredning nedlagd",
};
const stageLabel = (fas: string): string => STAGE_RENAME[fas] ?? fas;

// Friendlier display names for the main crime categories. The simpler name is
// shown as the tile heading; the original Brå category is kept as subtext.
const CATEGORY_RENAME: Record<string, string> = {
  "BrB 3 kap, brott mot liv och hälsa": "Vålds- och hälsobrott",
  "BrB 4, 5, 7 kap, brott mot frihet, frid med mera":
    "Hot-, frids- och frihetsbrott",
  "BrB 6 kap, sexualbrott": "Sexualbrott",
  "BrB 8 kap, tillgreppsbrott": "Stöld- och rånbrott",
  "BrB 9-11 kap, förmögenhetsbrott": "Ekonomiska brott",
  "BrB 12 kap, skadegörelsebrott": "Skadegörelsebrott",
  "BrB 13-15 kap, brott mot allmänheten":
    "Allmänfarliga brott och falskhetsbrott",
  "BrB 16-22 kap, brott mot staten": "Brott mot samhälle och myndigheter",
  Trafikbrottslagen: "Trafikbrott",
  Narkotikastrafflagen: "Narkotikabrott",
  "Övriga specialstraffrättsliga författningar": "Övriga speciallagsbrott",
  "Samtliga brottskategorier": "Alla brott",
};
const categoryLabel = (kat: string): string => CATEGORY_RENAME[kat] ?? kat;
const SUBCATEGORY_SEPARATOR = "\u001f";
const SUBCATEGORY_PREFIX = "sub:";

function subcategoryLabel(kat: string): string {
  const short = kat
    .replace(/^BrB\s+[^,]+,\s*/u, "")
    .replace(/^Trafikbrottslagen,\s*/u, "")
    .replace(/^Narkotikastrafflagen,\s*/u, "")
    .replace(/^Övriga specialstraffrättsliga författningar,\s*/u, "")
    .trim();
  return short ? short.charAt(0).toUpperCase() + short.slice(1) : kat;
}

function subcategoryKey(parent: string, subcategory: string): string {
  return `${SUBCATEGORY_PREFIX}${parent}${SUBCATEGORY_SEPARATOR}${subcategory}`;
}

function parseSubcategoryKey(value: string): { parent: string; subcategory: string } | null {
  if (!value.startsWith(SUBCATEGORY_PREFIX)) return null;
  const [parent, subcategory] = value.slice(SUBCATEGORY_PREFIX.length).split(
    SUBCATEGORY_SEPARATOR,
  );
  return parent && subcategory ? { parent, subcategory } : null;
}

const years = [...new Set(records.map((r) => r.ar))].sort((a, b) => a - b);

/** Crime-category names (raw Brå names), excluding the aggregate row. */
const categoryNames = [
  ...new Set(
    records
      .filter((r) => r.brottskategori !== TOTAL_ROW)
      .map((r) => r.brottskategori),
  ),
];

const subcategoryOptions = categoryNames.flatMap((parent) => {
  const names = [
    ...new Set(
      records
        .filter((r) => r.brottskategori === parent)
        .flatMap((r) => r.underkategorier ?? [])
        .map((s) => s.brottskategori),
    ),
  ];
  return names.map((subcategory) => ({
    parent,
    subcategory,
    value: subcategoryKey(parent, subcategory),
  }));
});
const categoryOptionValues = [
  TOTAL_ROW,
  ...categoryNames,
  ...subcategoryOptions.map((o) => o.value),
];

// Default to the most recent year that has clearance figures — the latest
// year is often still open and would show every category greyed out.
const yearsWithRate = years.filter((y) =>
  records.some(
    (r) => r.ar === y && r.brottskategori !== TOTAL_ROW && (r.lagforingsbeslut ?? 0) > 0,
  ),
);
// Initial year and view are read from the URL query (?ar=&vy=) so a specific
// view can be shared; they fall back to sensible defaults.
const urlParams = new URLSearchParams(location.search);
const urlYear = Number(urlParams.get("ar"));
let selectedYear = years.includes(urlYear)
  ? urlYear
  : (yearsWithRate.at(-1) ?? years.at(-1)!);
let selectedView: TreemapMode =
  urlParams.get("vy") === "total" ? "total" : "category";

/** Which chart is shown. */
type ChartType = "treemap" | "barchart";
let chartType: ChartType =
  urlParams.get("d") === "barchart" ? "barchart" : "treemap";

/** The bar chart's "Över tid" series — a crime category, or the total. */
const urlCategory = urlParams.get("k");
let selectedCategory =
  urlCategory && categoryOptionValues.includes(urlCategory)
    ? urlCategory
    : TOTAL_ROW;

// --- colours ---------------------------------------------------------------
// Category fills show lagföringsgrad in fixed 10-point intervals:
// black (low) → white (high).
// Investigation phases use a separate, quieter palette so the two encodings do
// not compete visually inside the treemap.
const RATE_COLORS = [
  "#050505",
  "#2A2A2A",
  "#555555",
  "#808080",
  "#AAAAAA",
  "#D5D5D5",
  "#FFFFFF",
];
const PHASE_COLORS = ["#07162D", "#0D2442", "#12345B", "#32A852"];
const stageColor = (index: number): string => PHASE_COLORS[index] ?? "#9ca3af";

const INVESTIGATION_COLOR = "#FF5600";
const FINAL_REPORT_COLOR = "#E94D12";
const NO_DATA = "#e5e7eb";
const RATE_LABELS = Array.from({ length: 7 }, (_, i) => i * 10);

/** Fill colour for a category, by clearance rate (null = no data). */
function fill(ratio: number | null): string {
  if (ratio == null) return NO_DATA;
  const bucket = Math.min(
    RATE_COLORS.length - 1,
    Math.max(0, Math.floor(ratio * 10)),
  );
  return RATE_COLORS[bucket];
}

// Colour key — the two main gates plus the prosecution split.
const LEGEND_ITEMS: Array<{ label: string; color: string }> = [
  { label: "Avskrivet", color: stageColor(0) },
  { label: "Skäligen misstänkt", color: INVESTIGATION_COLOR },
  { label: "Ej beslut om slutredovisning", color: stageColor(1) },
  { label: "Beslut om slutredovisning", color: FINAL_REPORT_COLOR },
  { label: "Utan lagföringsbeslut", color: stageColor(2) },
  { label: "Lagföringsbeslut", color: stageColor(3) },
];
// --- data shaping ----------------------------------------------------------
function toCategoryDatum(r: CrimeRecord): CategoryDatum {
  const stages: Stage[] = r.utredningsfaser_for_treemap.map((f, i) => ({
    name: stageLabel(f.fas),
    index: i,
    rawValue: f.antal,
    value: f.antal == null ? 0 : Math.max(0, f.antal),
  }));
  const prosecuted = r.lagforingsbeslut;
  return {
    name: categoryLabel(r.brottskategori),
    braName: r.brottskategori,
    reported: r.anmalda_brott,
    prosecuted,
    ratio: prosecuted == null ? null : prosecuted / r.anmalda_brott,
    stages,
    subcategories: (r.underkategorier ?? [])
      .filter((s) => (s.registrerade_brott_med_skalig_brottsmisstanke ?? 0) > 0)
      .map((s) => ({
        name: subcategoryLabel(s.brottskategori),
        braName: s.brottskategori,
        reported: s.anmalda_brott ?? null,
        registered: s.registrerade_brott_med_skalig_brottsmisstanke!,
        finalReported: s.beslut_om_slutredovisning,
        prosecuted: s.lagforingsbeslut,
      })),
    // Drillable only when the four stages are present and additive — i.e.
    // every value is known and non-negative, so they sum to reported.
    hasStageData: stages.every((s) => s.rawValue != null && s.rawValue >= 0),
  };
}

/** The crime categories for a year (excludes the "all categories" row). */
function categoriesFor(year: number): CategoryDatum[] {
  return records
    .filter((r) => r.ar === year && r.brottskategori !== TOTAL_ROW)
    .map(toCategoryDatum);
}

/** The "all crime categories combined" aggregate for a year. */
function totalFor(year: number): CategoryDatum {
  return toCategoryDatum(
    records.find((r) => r.ar === year && r.brottskategori === TOTAL_ROW)!,
  );
}

/** A bar-chart column from a category/total datum, under the given label. */
function toBarCategory(c: CategoryDatum, name: string): BarCategory {
  // Investigations = registered crimes = the three non-avskrivning
  // stages; null when stage figures are missing (e.g. 2025).
  const outcomes = c.stages.slice(1);
  const known = outcomes.every((s) => s.rawValue != null);
  return {
    name,
    reported: c.reported,
    investigations: known
      ? outcomes.reduce((sum, s) => sum + (s.rawValue ?? 0), 0)
      : null,
    prosecuted: c.prosecuted,
  };
}

/** Bar-chart columns per subcategory, within one main category and year. */
function barSubcategories(year: number, kat: string): BarCategory[] {
  const r = records.find((x) => x.ar === year && x.brottskategori === kat);
  if (!r || !r.underkategorier?.length) {
    return r ? [toBarCategory(toCategoryDatum(r), categoryLabel(kat))] : [];
  }
  return r.underkategorier
    .filter((s) => (s.registrerade_brott_med_skalig_brottsmisstanke ?? 0) > 0)
    .map((s) => ({
      name: subcategoryLabel(s.brottskategori),
      fullName: s.brottskategori,
      reported: s.anmalda_brott ?? null,
      investigations: s.registrerade_brott_med_skalig_brottsmisstanke,
      prosecuted: s.lagforingsbeslut,
    }));
}

function subcategoryBarForYear(
  year: number,
  parent: string,
  subcategory: string,
): BarCategory {
  const parentRecord = records.find(
    (x) => x.ar === year && x.brottskategori === parent,
  );
  const sub = parentRecord?.underkategorier?.find(
    (x) => x.brottskategori === subcategory,
  );
  return {
    name: String(year),
    fullName: subcategory,
    reported: sub?.anmalda_brott ?? null,
    investigations: sub?.registrerade_brott_med_skalig_brottsmisstanke ?? null,
    prosecuted: sub?.lagforingsbeslut ?? null,
  };
}

/** Bar-chart columns per crime category, for one year. */
function barCategories(year: number): BarCategory[] {
  return categoriesFor(year).map((c) => toBarCategory(c, c.name));
}

/** Bar-chart columns per year for one crime category (or the total), 2016–2025. */
function barYearsForCategory(kat: string): BarCategory[] {
  const parsed = parseSubcategoryKey(kat);
  if (parsed) {
    return years.map((y) =>
      subcategoryBarForYear(y, parsed.parent, parsed.subcategory),
    );
  }
  return years.map((y) => {
    const r = records.find((x) => x.ar === y && x.brottskategori === kat)!;
    return toBarCategory(toCategoryDatum(r), String(y));
  });
}

function selectedCategoryLabel(): string {
  const parsed = parseSubcategoryKey(selectedCategory);
  if (parsed) return subcategoryLabel(parsed.subcategory);
  return categoryLabel(selectedCategory);
}

// --- layout ----------------------------------------------------------------
const app = document.querySelector<HTMLDivElement>("#app")!;
app.innerHTML = `
  <main class="page">
    <header class="head">
      <details class="intro-toggle">
        <summary>
          <h1>krimviz</h1>
          <span class="intro-chevron" aria-hidden="true"></span>
        </summary>
        <p class="tagline">
          Anmälda brott i Sverige 2016&ndash;2025, och vilka typer av beslut
          som fattades på brotten, per brottskategori. Datan kommer från Brå,
          läs mer under "Om statistiken".
        </p>
      </details>
    </header>
    <div class="controls">
      <div class="control">
        <label for="chart-type">Diagramtyp</label>
        <select id="chart-type">
          <option value="treemap">Trädkarta</option>
          <option value="barchart">Stapeldiagram</option>
        </select>
      </div>
      <div class="control" id="view-control">
        <label for="view">Visa</label>
        <select id="view">
          <option value="category">Per brottskategori</option>
          <option value="total">Alla brott</option>
        </select>
      </div>
      <div class="control" id="bar-category-control" hidden>
        <label for="bar-category">Brottskategori</label>
        <select id="bar-category"></select>
      </div>
      <div class="control" id="year-control">
        <label for="year">År</label>
        <select id="year"></select>
      </div>
      <div class="legend" id="legend">
        <span class="legend-caption">Lagföringsgrad</span>
        <div class="legend-bar" id="legend-bar"></div>
        <div class="legend-labels" id="legend-labels"></div>
      </div>
    </div>
    <p class="hint" id="stage-key-row">
      <span id="hint-text"></span>
      <span class="stage-key" id="stage-key"></span>
    </p>
    <section id="treemap-view">
      <p class="note" id="note" hidden></p>
      <div id="treemap"></div>
    </section>
    <section class="chart-section" id="barchart-view" hidden>
      <h2 class="section-title" id="barchart-title"></h2>
      <div id="barchart"></div>
    </section>
    <details class="about">
      <summary>Om statistiken</summary>
      <div class="about-body">
        <p>
          Källa: Brottsförebyggande rådet (Brå),
          <a href="https://bra.se/statistik/statistik-om-rattsvasendet/handlaggningsresultat"
             target="_blank" rel="noopener">Handläggningsresultat</a>
          samt
          <a href="https://bra.se/statistik/statistik-om-rattsvasendet/anmalda-brott"
             target="_blank" rel="noopener">Anmälda brott</a>.
        </p>
        <p>
          Du kan ladda ner tidsserierna från Brå här:
          <a href="https://bra.se/download/18.578449f4196b9d04cbd2c1b/1747032897163/HR-tidsserie-2016-2024.xlsx"
             target="_blank" rel="noopener">Handläggningsresultat 2016&ndash;2024</a>
          och
          <a href="https://bra.se/download/18.11dab50419d723e44d315606/1776153587771/10La_anm_10_ar.xlsx"
             target="_blank" rel="noopener">Anmälda brott de senaste 10 åren</a>.
        </p>
        <table class="term-table">
          <thead>
            <tr>
              <th>Term</th>
              <th>Kort beskrivning</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Avskrivet</strong></td>
              <td>
                I denna visualisering betyder avskrivet den del av de anmälda
                brotten som inte registrerats med en skäligen misstänkt person.
                Om det sker utan att utredning inletts motsvarar det ett
                direktavskrivet brott; om det sker efter inledd förundersökning
                motsvarar det nedläggning.
              </td>
            </tr>
            <tr>
              <td><strong>Skäligen misstänkt</strong></td>
              <td>
                En person har registrerats som misstänkt på nivån skäligen
                misstänkt. Brå skriver: När förundersökningen övergår till ett
                utredningsstadium som riktar in sig mot någon misstänkt person
                omvandlas misstankegraden som regel till skäligen misstänkt.
              </td>
            </tr>
            <tr>
              <td><strong>Ej beslut om slutredovisning</strong></td>
              <td>Brottsmisstanken har inte gått vidare till slutredovisning.</td>
            </tr>
            <tr>
              <td><strong>Beslut om slutredovisning</strong></td>
              <td>Utredningen har slutredovisats för åklagares bedömning.</td>
            </tr>
            <tr>
              <td><strong>Utan lagföringsbeslut</strong></td>
              <td>Ärendet har inte lett till lagföring, till exempel inget åtal.</td>
            </tr>
            <tr>
              <td><strong>Lagföringsbeslut</strong></td>
              <td>
                Ärendet har lett till åtal, strafföreläggande eller
                åtalsunderlåtelse/straffvarning.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </main>
`;

const yearSelect = app.querySelector<HTMLSelectElement>("#year")!;
for (const y of [...years].reverse()) {
  yearSelect.appendChild(new Option(String(y), String(y)));
}
yearSelect.value = String(selectedYear);

const viewSelect = app.querySelector<HTMLSelectElement>("#view")!;
viewSelect.value = selectedView;
const totalOptionEl =
  viewSelect.querySelector<HTMLOptionElement>('option[value="total"]')!;

const chartTypeSelect = app.querySelector<HTMLSelectElement>("#chart-type")!;
chartTypeSelect.value = chartType;

const barCategorySelect = app.querySelector<HTMLSelectElement>("#bar-category")!;
barCategorySelect.appendChild(new Option("Samtliga kategorier", TOTAL_ROW));
for (const kat of categoryNames) {
  const group = document.createElement("optgroup");
  group.label = categoryLabel(kat);
  group.appendChild(new Option(categoryLabel(kat), kat));
  for (const { subcategory, value } of subcategoryOptions.filter(
    (o) => o.parent === kat,
  )) {
    group.appendChild(new Option(`– ${subcategoryLabel(subcategory)}`, value));
  }
  barCategorySelect.appendChild(group);
}
barCategorySelect.value = selectedCategory;

// Clearance-rate intervals — the same fixed buckets the category fills use.
app.querySelector<HTMLDivElement>("#legend-bar")!.style.background =
  `linear-gradient(to right, ${RATE_COLORS.map(
    (color, i) =>
      `${color} ${(i / RATE_COLORS.length) * 100}% ${
        ((i + 1) / RATE_COLORS.length) * 100
      }%`,
  ).join(", ")})`;
const legendLabels = app.querySelector<HTMLDivElement>("#legend-labels")!;
legendLabels.replaceChildren(
  ...RATE_LABELS.map((value) => {
    const label = document.createElement("span");
    label.textContent = value === 0 || value === 60 ? `${value}%` : "";
    return label;
  }),
);

const stageKey = app.querySelector<HTMLSpanElement>("#stage-key")!;
function renderStageKey(items: Array<{ label: string; color: string }>): void {
  stageKey.replaceChildren(
    ...items.map(({ label, color }) => {
      const item = document.createElement("span");
      item.className = "stage-key-item";
      item.innerHTML =
        `<span class="stage-swatch" style="background:${color}"></span>` +
        `<span>${label}</span>`;
      return item;
    }),
  );
}

const noteEl = app.querySelector<HTMLParagraphElement>("#note")!;
const legendEl = app.querySelector<HTMLDivElement>("#legend")!;
const stageKeyRowEl = app.querySelector<HTMLParagraphElement>("#stage-key-row")!;
const hintTextEl = app.querySelector<HTMLSpanElement>("#hint-text")!;
const treemapViewEl = app.querySelector<HTMLElement>("#treemap-view")!;
const barchartViewEl = app.querySelector<HTMLElement>("#barchart-view")!;
const barCategoryControlEl =
  app.querySelector<HTMLDivElement>("#bar-category-control")!;
const yearControlEl = app.querySelector<HTMLDivElement>("#year-control")!;
const barTitleEl = app.querySelector<HTMLHeadingElement>("#barchart-title")!;
const treemap = renderTreemap(app.querySelector<HTMLDivElement>("#treemap")!, {
  fill,
  stageColor,
  finalReportColor: FINAL_REPORT_COLOR,
  investigationColor: INVESTIGATION_COLOR,
});
const barchart = renderBarChart(app.querySelector<HTMLDivElement>("#barchart")!);

function refresh(): void {
  // Keep the URL in sync so the current view can be shared.
  history.replaceState(
    null,
    "",
    `?ar=${selectedYear}&vy=${selectedView}&d=${chartType}` +
      `&k=${encodeURIComponent(selectedCategory)}`,
  );

  // Show only the selected chart; the container must be visible before
  // Plotly renders into it.
  const showTreemap = chartType === "treemap";
  treemapViewEl.hidden = !showTreemap;
  barchartViewEl.hidden = showTreemap;
  stageKeyRowEl.hidden = !showTreemap;
  renderStageKey(showTreemap ? LEGEND_ITEMS : []);

  // The "Visa" total option reads "Alla brott" for the treemap, "Över tid"
  // for the bar chart.
  totalOptionEl.textContent = showTreemap ? "Alla brott" : "Över tid";

  // The bar chart's "Över tid" view: years on the x axis, with a category
  // picker (one category, or all categories combined). The year picker is
  // then unused.
  const overTime = !showTreemap && selectedView === "total";
  barCategoryControlEl.hidden = showTreemap;
  yearControlEl.hidden = overTime;

  if (!showTreemap) {
    legendEl.hidden = true;
    if (overTime) {
      barTitleEl.textContent =
        selectedCategory === TOTAL_ROW
          ? "Anmälda brott och utredningar över tid — samtliga kategorier"
          : `Anmälda brott och utredningar över tid — ` +
            `${selectedCategoryLabel()}`;
      barchart.render(barYearsForCategory(selectedCategory), true);
    } else if (selectedCategory !== TOTAL_ROW) {
      const parsed = parseSubcategoryKey(selectedCategory);
      if (parsed) {
        barTitleEl.textContent =
          `Skäligen misstänkta brott över tid — ` +
          `${subcategoryLabel(parsed.subcategory)}`;
        barchart.render(barYearsForCategory(selectedCategory), true);
      } else {
        barTitleEl.textContent =
          `Skäligen misstänkta brott per underkategori, ${selectedYear} — ` +
          `${categoryLabel(selectedCategory)}`;
        barchart.render(barSubcategories(selectedYear, selectedCategory), false);
      }
    } else {
      barTitleEl.textContent =
        `Anmälda brott och utredningar per brottskategori, ${selectedYear}`;
      barchart.render(barCategories(selectedYear), false);
    }
    return;
  }

  // --- treemap ---
  const data =
    selectedView === "total"
      ? [totalFor(selectedYear)]
      : categoriesFor(selectedYear);
  treemap.render(data, selectedYear, selectedView);

  // The clearance-rate legend only applies to the per-category treemap.
  legendEl.hidden = selectedView === "total";
  hintTextEl.textContent = "";

  // Warn when the year lacks stage / clearance figures (e.g. an open year).
  const missing =
    selectedView === "total"
      ? !data[0].hasStageData
      : data.every((d) => d.ratio == null);
  noteEl.hidden = !missing;
  if (missing) {
    noteEl.textContent =
      selectedView === "total"
        ? `Utredningsdata för ${selectedYear} är ännu inte redovisade.`
        : `Lagförings- och utredningsdata för ${selectedYear} är ännu inte ` +
          `redovisade — kategorierna visas utan färg och kan inte borras ner.`;
  }

}

chartTypeSelect.addEventListener("change", () => {
  chartType = chartTypeSelect.value as ChartType;
  if (chartType === "barchart") {
    selectedView = "total";
    selectedCategory = TOTAL_ROW;
    viewSelect.value = selectedView;
    barCategorySelect.value = selectedCategory;
  }
  refresh();
});
viewSelect.addEventListener("change", () => {
  selectedView = viewSelect.value as TreemapMode;
  refresh();
});
yearSelect.addEventListener("change", () => {
  selectedYear = Number(yearSelect.value);
  refresh();
});
barCategorySelect.addEventListener("change", () => {
  selectedCategory = barCategorySelect.value;
  refresh();
});

refresh();
