/** Recharts tooltip styled from the theme tokens (the default is a white box). */
export const CHART_TOOLTIP = {
  contentStyle: {
    background: "var(--surface-glass-overlay)",
    border: "1px solid var(--border-strong)",
    borderRadius: 10,
    color: "var(--fg-primary)",
    fontSize: 12,
  },
  itemStyle: { color: "var(--fg-primary)" },
  labelStyle: { color: "var(--fg-secondary)" },
} as const;
