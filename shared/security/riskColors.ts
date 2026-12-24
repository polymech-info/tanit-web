import type { SecurityRisk } from "./types";

/** CSS color tokens for risk levels — works in both light and dark themes. */

export const RISK_TEXT_COLORS: Record<SecurityRisk, string> = {
  low:      "var(--risk-low,      #22c55e)",
  medium:   "var(--risk-medium,   #f59e0b)",
  high:     "var(--risk-high,     #ef4444)",
  critical: "var(--risk-critical, #7c3aed)",
};

export const RISK_BG_COLORS: Record<SecurityRisk, string> = {
  low:      "var(--risk-low-bg,      rgba(34,197,94,0.12))",
  medium:   "var(--risk-medium-bg,   rgba(245,158,11,0.12))",
  high:     "var(--risk-high-bg,     rgba(239,68,68,0.12))",
  critical: "var(--risk-critical-bg, rgba(124,58,237,0.12))",
};

export const RISK_BORDER_COLORS: Record<SecurityRisk, string> = {
  low:      "var(--risk-low-border,      rgba(34,197,94,0.35))",
  medium:   "var(--risk-medium-border,   rgba(180,130,100,0.35))",
  high:     "var(--risk-high-border,     rgba(228, 129, 0, 0.58))",
  critical: "var(--risk-critical-border, rgba(255, 0, 0, 0.6))",
};

export const RISK_LABELS: Record<SecurityRisk, string> = {
  low:      "Low",
  medium:   "Medium",
  high:     "High",
  critical: "Critical",
};

export const RISK_EMOJI: Record<SecurityRisk, string> = {
  low:      "●",
  medium:   "▲",
  high:     "⬥",
  critical: "★",
};

export function riskTextColor(risk: SecurityRisk): string {
  return RISK_TEXT_COLORS[risk] ?? RISK_TEXT_COLORS.medium;
}
export function riskBgColor(risk: SecurityRisk): string {
  return RISK_BG_COLORS[risk] ?? RISK_BG_COLORS.medium;
}
export function riskBorderColor(risk: SecurityRisk): string {
  return RISK_BORDER_COLORS[risk] ?? RISK_BORDER_COLORS.medium;
}
export function riskLabel(risk: SecurityRisk): string {
  return RISK_LABELS[risk] ?? risk;
}
