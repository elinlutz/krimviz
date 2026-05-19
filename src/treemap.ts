/**
 * Plotly treemap of Swedish crime statistics for a single year.
 *
 * Hierarchy (category mode):
 *   year → crime category
 *        → { Avskrivet, Skäligen misstänkt }
 *        → Skäligen misstänkt → crime subcategories where Brå reports them
 *
 * "Skäligen misstänkt" is registered crimes with a reasonable suspicion.
 * "total" mode drops the category level and breaks all crime down the same
 * way. Clicking a tile drills in; the breadcrumb drills back out.
 */
import Plotly from "plotly.js-dist-min";

/** Short stage labels, indexed by chain position (0 = earliest dropout). */
const STAGE_SHORT = [
  "Avskrivet",
  "Utan lagföringsbeslut",
  "Utan lagföringsbeslut",
  "Lagföringsbeslut",
];

export interface Stage {
  /** Full stage name from the data. */
  name: string;
  /** Chain position 0–3 (0 = earliest dropout, 3 = prosecution decision). */
  index: number;
  /** Non-negative value used as the rectangle area. */
  value: number;
  /** Original computed value — may be negative, or null when unavailable. */
  rawValue: number | null;
}

export interface SubcategoryDatum {
  /** Friendly display label. */
  name: string;
  /** Original Brå subcategory label. */
  braName: string;
  /** Reported crimes, where the anmälda-brott source has a matching row. */
  reported: number | null;
  /** Registered crimes with reasonable suspicion. */
  registered: number;
  /** Decisions to report/finalize the case. */
  finalReported: number | null;
  /** Prosecution decisions, or null when unavailable. */
  prosecuted: number | null;
}

export interface CategoryDatum {
  /** Friendly display name, shown as the tile heading. */
  name: string;
  /** Original Brå category name, shown as tile subtext. */
  braName: string;
  /** Reported crimes — drives the category tile area. */
  reported: number;
  /** Clearance rate (prosecuted / reported), or null when unavailable. */
  ratio: number | null;
  /** Prosecution decisions (lagforingsbeslut), or null when unavailable. */
  prosecuted: number | null;
  stages: Stage[];
  subcategories: SubcategoryDatum[];
  /** True when the four stages are additive and can be drilled into. */
  hasStageData: boolean;
}

export interface TreemapOptions {
  /** Fill colour for a category, given its clearance rate (null = no data). */
  fill(ratio: number | null): string;
  /** Fill colour for a stage sub-rectangle, by chain position 0–3. */
  stageColor(index: number): string;
  /** Fill colour for the "Beslut om slutredovisning" grouping tile. */
  finalReportColor: string;
  /** Fill colour for the "Skäligen misstänkt" grouping tile. */
  investigationColor: string;
}

/**
 * "category": one drillable tile per crime category.
 * "total": the breakdown of all crime categories combined.
 */
export type TreemapMode = "category" | "total";

export interface TreemapHandle {
  render(data: CategoryDatum[], year: number, mode: TreemapMode): void;
}

const fmtInt = (n: number): string => n.toLocaleString("sv-SE");
const fmtPct = (r: number | null): string =>
  r == null ? "uppgift saknas" : `${(r * 100).toFixed(1).replace(".", ",")} %`;

export function renderTreemap(
  container: HTMLElement,
  options: TreemapOptions,
): TreemapHandle {
  function render(data: CategoryDatum[], year: number, mode: TreemapMode): void {
    const ids: string[] = [];
    const parents: string[] = [];
    const labels: string[] = [];
    const values: number[] = [];
    const colors: string[] = [];
    const text: string[] = [];
    const hover: string[] = [];

    const negativeCategory = (cat: CategoryDatum): boolean =>
      cat.stages.some((s) => s.rawValue != null && s.rawValue < 0);
    const investigationCount = (cat: CategoryDatum): number =>
      cat.stages.slice(1).reduce((s, st) => s + (st.rawValue ?? 0), 0);
    const hasInvestigationBase = (cat: CategoryDatum): boolean =>
      cat.stages.slice(1).every((s) => s.rawValue != null && s.rawValue >= 0) &&
      investigationCount(cat) > 0;
    const finalReportedFromStages = (cat: CategoryDatum): number | null => {
      const notProsecuted = cat.stages[2]?.rawValue;
      const prosecuted = cat.stages[3]?.rawValue;
      return notProsecuted == null || prosecuted == null
        ? null
        : notProsecuted + prosecuted;
    };

    const reportedTextLine = (
      count: number,
      reported: number | null,
    ): string =>
      reported != null && reported > 0
        ? `<br><span style="font-size:10px">${fmtPct(
            count / reported,
          )} av anmälda brott</span>`
        : "";

    const reportedHoverLine = (
      count: number,
      reported: number | null,
    ): string =>
      reported != null && reported > 0
        ? `<br>Andel av anmälda brott: ${fmtPct(count / reported)}`
        : "";

    // Root: the selected year. branchvalues "total" requires every parent's
    // value to equal the sum of its children, which holds here — the stages
    // are derived to sum to reported crimes.
    const rootId = `år-${year}`;

    /** Append one investigation-stage leaf tile under `parentId`. */
    const pushStage = (
      parentId: string,
      context: string,
      reported: number,
      st: Stage,
    ): void => {
      const count = st.rawValue ?? 0;
      ids.push(`${parentId}|${st.index}`);
      parents.push(parentId);
      labels.push(STAGE_SHORT[st.index]);
      values.push(st.value);
      colors.push(options.stageColor(st.index));
      text.push(fmtPct(count / reported));
      hover.push(
        `<b>${context}</b>` +
          `<br>${st.name}` +
          `<br>Antal: ${fmtInt(count)}` +
          `<br>Andel av anmälda brott: ${fmtPct(count / reported)}`,
      );
    };

    const pushProsecutionSplit = (
      parentId: string,
      context: string,
      registered: number,
      prosecuted: number | null,
      reported: number | null = null,
    ): void => {
      const prosecutionCount = prosecuted ?? 0;
      const withoutProsecution = Math.max(0, registered - prosecutionCount);
      if (withoutProsecution > 0) {
        ids.push(`${parentId}|utan-lagforingsbeslut`);
        parents.push(parentId);
        labels.push("Utan lagföringsbeslut");
        values.push(withoutProsecution);
        colors.push(options.stageColor(2));
        text.push(
          `${fmtInt(withoutProsecution)} · ${fmtPct(
            withoutProsecution / registered,
          )}${reportedTextLine(withoutProsecution, reported)}`,
        );
        hover.push(
          `<b>${context}</b>` +
            `<br>Utan lagföringsbeslut` +
            `<br>Antal: ${fmtInt(withoutProsecution)}` +
            `<br>Andel av skäligen misstänkta: ${fmtPct(
              withoutProsecution / registered,
            )}` +
            reportedHoverLine(withoutProsecution, reported),
        );
      }
      if (prosecuted != null && prosecuted > 0) {
        ids.push(`${parentId}|lagforingsbeslut`);
        parents.push(parentId);
        labels.push("Lagföringsbeslut");
        values.push(prosecuted);
        colors.push(options.stageColor(3));
        text.push(
          `${fmtInt(prosecuted)} · ${fmtPct(
            prosecuted / registered,
          )}${reportedTextLine(prosecuted, reported)}`,
        );
        hover.push(
          `<b>${context}</b>` +
            `<br>Lagföringsbeslut` +
            `<br>Antal: ${fmtInt(prosecuted)}` +
            `<br>Andel av skäligen misstänkta: ${fmtPct(
              prosecuted / registered,
            )}` +
            reportedHoverLine(prosecuted, reported),
        );
      }
    };

    const pushFinalReportSplit = (
      parentId: string,
      context: string,
      registered: number,
      finalReported: number | null,
      prosecuted: number | null,
      reported: number | null = null,
    ): void => {
      const finalCount = finalReported ?? 0;
      const notFinalReported = Math.max(0, registered - finalCount);
      if (notFinalReported > 0) {
        ids.push(`${parentId}|ej-slutredovisning`);
        parents.push(parentId);
        labels.push("Ej beslut om slutredovisning");
        values.push(notFinalReported);
        colors.push(options.stageColor(1));
        text.push(
          `${fmtInt(notFinalReported)} · ${fmtPct(
            notFinalReported / registered,
          )}${reportedTextLine(notFinalReported, reported)}`,
        );
        hover.push(
          `<b>${context}</b>` +
            `<br>Ej beslut om slutredovisning` +
            `<br>Antal: ${fmtInt(notFinalReported)}` +
            `<br>Andel av skäligen misstänkta: ${fmtPct(
              notFinalReported / registered,
            )}` +
            reportedHoverLine(notFinalReported, reported),
        );
      }

      if (finalReported != null && finalReported > 0) {
        const finalId = `${parentId}|slutredovisning`;
        ids.push(finalId);
        parents.push(parentId);
        labels.push("Beslut om slutredovisning");
        values.push(finalReported);
        colors.push(options.finalReportColor);
        text.push(
          `${fmtInt(finalReported)} · ${fmtPct(
            finalReported / registered,
          )}${reportedTextLine(finalReported, reported)}`,
        );
        hover.push(
          `<b>${context}</b>` +
            `<br>Beslut om slutredovisning` +
            `<br>Antal: ${fmtInt(finalReported)}` +
            `<br>Andel av skäligen misstänkta: ${fmtPct(
              finalReported / registered,
            )}` +
            reportedHoverLine(finalReported, reported) +
            `<br>Klicka för att se lagföringsbeslut.`,
        );

        const prosecutionCount = prosecuted ?? 0;
        const withoutProsecution = Math.max(0, finalReported - prosecutionCount);
        if (withoutProsecution > 0) {
          ids.push(`${finalId}|utan-lagforingsbeslut`);
          parents.push(finalId);
          labels.push("Utan lagföringsbeslut");
          values.push(withoutProsecution);
          colors.push(options.stageColor(2));
          text.push(
            `${fmtInt(withoutProsecution)} · ${fmtPct(
              withoutProsecution / registered,
            )}${reportedTextLine(withoutProsecution, reported)}`,
          );
          hover.push(
            `<b>${context}</b>` +
              `<br>Slutredovisade utan lagföringsbeslut` +
              `<br>Antal: ${fmtInt(withoutProsecution)}` +
              `<br>Andel av skäligen misstänkta: ${fmtPct(
                withoutProsecution / registered,
              )}` +
              reportedHoverLine(withoutProsecution, reported) +
              `<br>Andel av slutredovisade: ${fmtPct(
                withoutProsecution / finalReported,
              )}`,
          );
        }
        if (prosecuted != null && prosecuted > 0) {
          ids.push(`${finalId}|lagforingsbeslut`);
          parents.push(finalId);
          labels.push("Lagföringsbeslut");
          values.push(prosecuted);
          colors.push(options.stageColor(3));
          text.push(
            `${fmtInt(prosecuted)} · ${fmtPct(
              prosecuted / registered,
            )}${reportedTextLine(prosecuted, reported)}`,
          );
          hover.push(
            `<b>${context}</b>` +
              `<br>Lagföringsbeslut` +
              `<br>Antal: ${fmtInt(prosecuted)}` +
              `<br>Andel av skäligen misstänkta: ${fmtPct(
                prosecuted / registered,
              )}` +
              reportedHoverLine(prosecuted, reported) +
              `<br>Andel av slutredovisade: ${fmtPct(
                prosecuted / finalReported,
              )}`,
          );
        }
      }
    };

    /**
     * Append the breakdown of `cat` under `parentId`: Avskrivet plus the
     * Skäligen misstänkt branch, which holds the investigation outcomes.
     */
    const pushBreakdown = (
      parentId: string,
      context: string,
      cat: CategoryDatum,
    ): void => {
      // Avskrivet — crimes never registered with a suspicion.
      pushStage(parentId, context, cat.reported, cat.stages[0]);

      // Skäligen misstänkt — registered crimes with reasonable suspicion.
      const outcomes = cat.stages.slice(1);
      const invValue = outcomes.reduce((s, st) => s + st.value, 0);
      const invCount = outcomes.reduce((s, st) => s + (st.rawValue ?? 0), 0);
      const invId = `${parentId}|utredningar`;
      ids.push(invId);
      parents.push(parentId);
      labels.push("Skäligen misstänkt");
      values.push(invValue);
      colors.push(options.investigationColor);
      text.push(fmtPct(invCount / cat.reported));
      hover.push(
        `<b>${context}</b>` +
          `<br>Skäligen misstänkt` +
          `<br><span style="font-size:11px;color:#9ca3af">Registrerade brott ` +
          `med skälig brottsmisstanke</span>` +
          `<br>Antal: ${fmtInt(invCount)}` +
          `<br>Andel av anmälda brott: ${fmtPct(invCount / cat.reported)}` +
          `<br>Klicka för att se ${
            cat.subcategories.length > 0 ? "underkategorier" : "utfall"
          }.`,
      );
      if (cat.subcategories.length > 0) {
        for (const sub of cat.subcategories) {
          const ratio =
            sub.prosecuted == null || sub.registered <= 0
              ? null
              : sub.prosecuted / sub.registered;
          const subId = `${invId}|${sub.braName}`;
          ids.push(subId);
          parents.push(invId);
          labels.push(sub.name);
          values.push(sub.registered);
          colors.push(options.fill(ratio));
          text.push(
            `${fmtInt(sub.registered)} · ${
              ratio == null ? "lagföring saknas" : `${fmtPct(ratio)} lagförda`
            }`,
          );
          hover.push(
            `<b>${sub.name}</b>` +
              `<br><span style="font-size:11px;color:#9ca3af">${sub.braName}</span>` +
              `<br><span style="font-size:11px;color:#9ca3af">${context}</span>` +
              `<br>Skäligen misstänkt: ${fmtInt(sub.registered)}` +
              `<br>Lagföringsbeslut: ${
                sub.prosecuted == null ? "saknas" : fmtInt(sub.prosecuted)
              }` +
              `<br>Andel lagförda av skäligen misstänkta: ${fmtPct(ratio)}` +
              `<br>Klicka för att se slutredovisningsbeslut.`,
          );

          pushFinalReportSplit(
            subId,
            sub.name,
            sub.registered,
            sub.finalReported,
            sub.prosecuted,
            sub.reported,
          );
        }
      } else {
        const finalReported = finalReportedFromStages(cat);
        if (finalReported != null) {
          pushFinalReportSplit(
            invId,
            context,
            invCount,
            finalReported,
            cat.prosecuted,
            cat.reported,
          );
        } else {
          pushProsecutionSplit(
            invId,
            context,
            invValue,
            cat.prosecuted,
            cat.reported,
          );
        }
      }
    };

    const pushScaledBreakdown = (
      parentId: string,
      context: string,
      cat: CategoryDatum,
    ): void => {
      const invCount = investigationCount(cat);
      const invId = `${parentId}|utredningar`;
      ids.push(invId);
      parents.push(parentId);
      labels.push("Skäligen misstänkt");
      values.push(cat.reported);
      colors.push(options.investigationColor);
      text.push(fmtPct(invCount / cat.reported));
      hover.push(
        `<b>${context}</b>` +
          `<br>Skäligen misstänkt` +
          `<br><span style="font-size:11px;color:#9ca3af">Registrerade brott ` +
          `med skälig brottsmisstanke</span>` +
          `<br>Antal: ${fmtInt(invCount)}` +
          `<br>Anmälda brott: ${fmtInt(cat.reported)}` +
          `<br>Andel av anmälda brott: ${fmtPct(invCount / cat.reported)}` +
          `<br><i>Delrutornas area är normaliserad eftersom skäligen ` +
          `misstänkta överstiger anmälda brott.</i>` +
          `<br>Klicka för att se ${
            cat.subcategories.length > 0 ? "underkategorier" : "utfall"
          }.`,
      );

      if (cat.subcategories.length > 0) {
        for (const sub of cat.subcategories) {
          const visualValue = (cat.reported * sub.registered) / invCount;
          const ratio =
            sub.prosecuted == null || sub.registered <= 0
              ? null
              : sub.prosecuted / sub.registered;
          const subId = `${invId}|${sub.braName}`;
          ids.push(subId);
          parents.push(invId);
          labels.push(sub.name);
          values.push(visualValue);
          colors.push(options.fill(ratio));
          text.push(
            `${fmtInt(sub.registered)} · ${
              ratio == null ? "lagföring saknas" : `${fmtPct(ratio)} lagförda`
            }`,
          );
          hover.push(
            `<b>${sub.name}</b>` +
              `<br><span style="font-size:11px;color:#9ca3af">${sub.braName}</span>` +
              `<br>Skäligen misstänkt: ${fmtInt(sub.registered)}` +
              `<br>Lagföringsbeslut: ${
                sub.prosecuted == null ? "saknas" : fmtInt(sub.prosecuted)
              }` +
              `<br>Andel lagförda av skäligen misstänkta: ${fmtPct(ratio)}` +
              `<br><i>Visuell area är normaliserad till kategorins anmälda brott.</i>` +
              `<br>Klicka för att se slutredovisningsbeslut.`,
          );
        }
      } else {
        const prosecutionCount = cat.prosecuted ?? 0;
        const withoutProsecution = Math.max(0, invCount - prosecutionCount);
        const prosecutionVisual = (cat.reported * prosecutionCount) / invCount;
        const withoutVisual = cat.reported - prosecutionVisual;
        if (withoutProsecution > 0) {
          ids.push(`${invId}|utan-lagforingsbeslut`);
          parents.push(invId);
          labels.push("Utan lagföringsbeslut");
          values.push(withoutVisual);
          colors.push(options.stageColor(2));
          text.push(
            `${fmtInt(withoutProsecution)} · ${fmtPct(
              withoutProsecution / invCount,
            )}<br><span style="font-size:10px">${fmtPct(
              withoutProsecution / cat.reported,
            )} av anmälda brott</span>`,
          );
          hover.push(
            `<b>${context}</b>` +
              `<br>Utan lagföringsbeslut` +
              `<br>Antal: ${fmtInt(withoutProsecution)}` +
              `<br>Andel av skäligen misstänkta: ${fmtPct(
                withoutProsecution / invCount,
              )}` +
              `<br>Andel av anmälda brott: ${fmtPct(
                withoutProsecution / cat.reported,
              )}` +
              `<br><i>Visuell area är normaliserad till kategorins anmälda brott.</i>`,
          );
        }
        if (cat.prosecuted != null && cat.prosecuted > 0) {
          ids.push(`${invId}|lagforingsbeslut`);
          parents.push(invId);
          labels.push("Lagföringsbeslut");
          values.push(prosecutionVisual);
          colors.push(options.stageColor(3));
          text.push(
            `${fmtInt(cat.prosecuted)} · ${fmtPct(
              cat.prosecuted / invCount,
            )}<br><span style="font-size:10px">${fmtPct(
              cat.prosecuted / cat.reported,
            )} av anmälda brott</span>`,
          );
          hover.push(
            `<b>${context}</b>` +
              `<br>Lagföringsbeslut` +
              `<br>Antal: ${fmtInt(cat.prosecuted)}` +
              `<br>Andel av skäligen misstänkta: ${fmtPct(
                cat.prosecuted / invCount,
              )}` +
              `<br>Andel av anmälda brott: ${fmtPct(
                cat.prosecuted / cat.reported,
              )}` +
              `<br><i>Visuell area är normaliserad till kategorins anmälda brott.</i>`,
          );
        }
      }
    };

    if (mode === "total") {
      // One root, then the breakdown of all crime combined.
      const all = data[0];
      ids.push(rootId);
      parents.push("");
      labels.push(String(year));
      values.push(all.reported);
      colors.push("#f3f4f6");
      text.push(`${fmtInt(all.reported)} anmälda brott`);
      hover.push(
        `<b>Alla brott ${year}</b><br>Anmälda brott: ${fmtInt(all.reported)}`,
      );

      if (all.hasStageData) {
        pushBreakdown(rootId, "Alla brott", all);
      } else {
        ids.push(`${rootId}|alla`);
        parents.push(rootId);
        labels.push(all.name);
        values.push(all.reported);
        colors.push(options.fill(all.ratio));
        text.push(`<span style="font-size:10px">Utredningsfaser saknas</span>`);
        hover.push(
          `<b>${all.name}</b>` +
            `<br>Anmälda brott: ${fmtInt(all.reported)}` +
            `<br><i>Utredningsfaser saknas för ${year}.</i>`,
        );
      }
    } else {
      // One root, then one tile per crime category; each category drills into
      // its breakdown.
      const total = data.reduce((s, c) => s + c.reported, 0);
      ids.push(rootId);
      parents.push("");
      labels.push(String(year));
      values.push(total);
      colors.push("#f3f4f6");
      text.push(`${fmtInt(total)} anmälda brott`);
      hover.push(`<b>${year}</b><br>Anmälda brott: ${fmtInt(total)}`);

      for (const cat of data) {
        const catId = `${rootId}|${cat.name}`;
        ids.push(catId);
        parents.push(rootId);
        labels.push(cat.name);
        values.push(cat.reported);
        colors.push(options.fill(cat.ratio));
        // Tile: the friendly name is the `label`; the Brå category and the
        // figures sit below it as smaller subtext.
        const stats =
          cat.ratio == null
            ? `${fmtInt(cat.reported)} anmälda · lagföring saknas`
            : `${fmtInt(cat.reported)} anmälda · ${fmtPct(cat.ratio)} lagförda`;
        text.push(
          `<span style="font-size:10px">${cat.braName}</span>` +
            `<br><span style="font-size:10px">${stats}</span>`,
        );

        const hasNegative = negativeCategory(cat);
        const issue = hasNegative
          ? `<br><i>Fler brott är registrerade med skälig misstanke än ` +
            `antalet anmälda brott. Klicka för att visa utredningsvy med ` +
            `skäligen misstänkta som bas.</i>`
          : !cat.hasStageData
            ? `<br><i>Utredningsfaser saknas för ${year}.</i>`
            : `<br>Klicka för att se utfall.`;
        hover.push(
          `<b>${cat.name}</b>` +
            `<br><span style="font-size:11px;color:#9ca3af">${cat.braName}</span>` +
            `<br>Anmälda brott: ${fmtInt(cat.reported)}` +
            `<br>Lagföringsbeslut: ${
              cat.prosecuted == null ? "saknas" : fmtInt(cat.prosecuted)
            }` +
            `<br>Andel lagförda: ${fmtPct(cat.ratio)}` +
            issue,
        );

        if (cat.hasStageData) {
          pushBreakdown(catId, cat.name, cat);
        } else if (hasNegative && hasInvestigationBase(cat)) {
          pushScaledBreakdown(catId, cat.name, cat);
        }
      }
    }

    const trace = {
      type: "treemap",
      ids,
      parents,
      labels,
      values,
      text,
      textinfo: "label+text",
      textposition: "middle center",
      branchvalues: "total",
      // Category mode opens with each category already split into
      // Avskrivet/Skäligen misstänkt; total mode opens one level shallower.
      maxdepth: mode === "category" ? 3 : 2,
      marker: { colors, line: { width: 1.5, color: "#ffffff" } },
      tiling: { pad: 3 },
      pathbar: { visible: true, thickness: 26 },
      hovertext: hover,
      hovertemplate: "%{hovertext}<extra></extra>",
      hoverlabel: {
        bgcolor: "#1a1a1a",
        bordercolor: "#1a1a1a",
        font: { color: "#ffffff", size: 12 },
        align: "left",
      },
    };

    const layout = {
      margin: { t: 0, l: 0, r: 0, b: 0 },
      paper_bgcolor: "#ffffff",
      font: {
        family: '"Manrope", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
        size: 13,
        color: "#1a1a1a",
      },
    };

    void Plotly.react(
      container,
      [trace as unknown as Plotly.Data],
      layout as unknown as Partial<Plotly.Layout>,
      { responsive: true, displayModeBar: false },
    );

  }

  return { render };
}
