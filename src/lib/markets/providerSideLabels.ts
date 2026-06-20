import { normalizeOutcomeText } from "@/lib/markets/compactOutcomeLabel";

export type ExplicitSideLabels = {
  YES: string;
  NO: string;
};

function normalizeSideLabel(value: string | null | undefined): string | null {
  const text = normalizeOutcomeText(value);
  return text || null;
}

function isYesLabel(value: string): boolean {
  return /^(yes|y)$/i.test(value);
}

function isNoLabel(value: string): boolean {
  return /^(no|n)$/i.test(value);
}

function canonicalOverUnderLabel(value: string): "Over" | "Under" | null {
  if (/\bover\b/i.test(value)) return "Over";
  if (/\bunder\b/i.test(value)) return "Under";
  return null;
}

export function deriveExplicitSideLabels(args: {
  yesRawLabel: string | null | undefined;
  noRawLabel: string | null | undefined;
}): ExplicitSideLabels | null {
  const yes = normalizeSideLabel(args.yesRawLabel);
  const no = normalizeSideLabel(args.noRawLabel);
  if (!yes || !no) return null;

  if (yes.toLowerCase() === no.toLowerCase()) return null;
  if (isYesLabel(yes) && isNoLabel(no)) return null;

  const yesOverUnder = canonicalOverUnderLabel(yes);
  const noOverUnder = canonicalOverUnderLabel(no);
  if (yesOverUnder && noOverUnder && yesOverUnder !== noOverUnder) {
    return { YES: yesOverUnder, NO: noOverUnder };
  }

  return { YES: yes, NO: no };
}
