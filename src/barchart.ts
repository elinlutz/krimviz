/**
 * Plotly bar chart with counts on the y axis. The x axis is either crime
 * categories (one year) or years 2016–2025 (the national total). Per column:
 *   - one bar for reported crimes (anmälda brott)
 *   - one bar for the investigations (skäligen misstänkt), with
 *     lagföringsbeslut drawn at its base.
 */
import Plotly from "plotly.js-dist-min";

export interface BarCategory {
  name: string;
  /** Original Brå label, shown in hover when the axis uses a shorter label. */
  fullName?: string;
  /** Reported crimes (anmälda brott). */
  reported: number | null;
  /** Investigations (registered with reasonable suspicion), or null. */
  investigations: number | null;
  /** Prosecuted (lagföringsbeslut), or null. */
  prosecuted: number | null;
}

export interface BarHandle {
  /** `byYear` keeps the given order (chronological); otherwise sorts by size. */
  render(items: BarCategory[], byYear: boolean): void;
}

export function renderBarChart(container: HTMLElement): BarHandle {
  function render(items: BarCategory[], byYear: boolean): void {
    // Years stay chronological; categories are sorted largest-first.
    const sorted = byYear
      ? items
      : [...items].sort(
          (a, b) =>
            (b.reported ?? b.investigations ?? 0) -
            (a.reported ?? a.investigations ?? 0),
        );
    const names = sorted.map((c) => c.name);
    const hoverNames = sorted.map((c) => c.fullName ?? c.name);
    const hasReported = sorted.some((c) => c.reported != null);

    /** A part formatted as a share of `whole`. */
    const shareOf = (part: number | null, whole: number | null): string =>
      part != null && whole != null && whole > 0
        ? `${Math.round((part / whole) * 100)} %`
        : "–";
    // Investigations as a share of reported crimes; lagföringsbeslut as a
    // share of investigations.
    const investigationsShare = sorted.map((c) =>
      c.reported == null
        ? "underkategori inom skälig misstanke"
        : `${shareOf(c.investigations, c.reported)} av anmälda brott`,
    );
    const prosecutedShare = sorted.map((c) =>
      shareOf(c.prosecuted, c.investigations),
    );
    const prosecutedReportedShare = sorted.map((c) =>
      shareOf(c.prosecuted, c.reported),
    );
    let traces: Array<Record<string, unknown>> = [
      {
        type: "bar",
        name: "Anmälda brott",
        x: names,
        y: sorted.map((c) => c.reported),
        visible: true,
        offsetgroup: "reported",
        marker: { color: "#07162D" },
        customdata: hoverNames,
        hovertemplate: "%{customdata}<br>Anmälda brott: %{y:,d}<extra></extra>",
      },
      {
        type: "bar",
        name: "Skäligen misstänkt",
        x: names,
        y: sorted.map((c) => c.investigations),
        visible: true,
        offsetgroup: "investigations",
        marker: { color: "#FF5600" },
        customdata: sorted.map((_, i) => [hoverNames[i], investigationsShare[i]]),
        hovertemplate:
          "%{customdata[0]}<br>Skäligen misstänkt: %{y:,d}" +
          "<br>%{customdata[1]}<extra></extra>",
      },
      {
        // Drawn after — and in the same offsetgroup as — "Skäligen misstänkt",
        // so it overlays the base of that bar rather than stacking on top.
        type: "bar",
        name: "Lagföringsbeslut",
        x: names,
        y: sorted.map((c) => c.prosecuted),
        offsetgroup: "investigations",
        marker: { color: "#32A852" },
        customdata: sorted.map((_, i) => [
          hoverNames[i],
          prosecutedShare[i],
          prosecutedReportedShare[i],
        ]),
        hovertemplate:
          "%{customdata[0]}<br>Lagföringsbeslut: %{y:,d}" +
          "<br>%{customdata[1]} av skäligen misstänkt" +
          "<br>%{customdata[2]} av anmälda brott<extra></extra>",
      },
    ];

    if (!hasReported) {
      traces = traces.filter(
        (trace) => trace.name !== "Anmälda brott",
      );
    }

    const layout = {
      barmode: "group",
      bargap: 0.3,
      paper_bgcolor: "#ffffff",
      plot_bgcolor: "#ffffff",
      margin: { t: 8, l: 64, r: 16, b: 16 },
      // Swedish number formatting: decimal comma, thousands space.
      separators: ", ",
      font: {
        family: '"Manrope", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
        size: 12,
        color: "#1a1a1a",
      },
      xaxis: {
        // Force a categorical axis with one tick per value — otherwise Plotly
        // reads the year strings as numbers and thins the labels out.
        type: "category",
        tickmode: "linear",
        dtick: 1,
        tickangle: byYear ? 0 : -45,
        automargin: true,
      },
      yaxis: {
        gridcolor: "#eef0f2",
        zeroline: false,
        rangemode: "tozero",
        tickformat: "~s",
      },
      legend: {
        orientation: "h",
        x: 1,
        xanchor: "right",
        y: 1.12,
        yanchor: "bottom",
        font: { size: 12 },
      },
      hovermode: "closest",
    };

    void Plotly.react(
      container,
      traces as unknown as Plotly.Data[],
      layout as unknown as Partial<Plotly.Layout>,
      { responsive: true, displayModeBar: false },
    );
  }

  return { render };
}
