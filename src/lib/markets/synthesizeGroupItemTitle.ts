import { compactOutcomeLabel } from "./compactOutcomeLabel";

function asText(value: string | null | undefined): string | null {
  const text = String(value ?? "").trim();
  return text.length > 0 ? text : null;
}

export function synthesizeGroupItemTitle(
  question: string | null | undefined,
): string | null {
  const text = asText(question);
  if (!text) return null;

  const highMatch = text.match(
    /\(HIGH\)\s*([$€£]?\s*[-+]?\d[\d,]*(?:\.\d+)?)/i,
  );
  if (highMatch) return `↑ ${highMatch[1].replace(/\s+/g, "").trim()}`;

  const lowMatch = text.match(/\(LOW\)\s*([$€£]?\s*[-+]?\d[\d,]*(?:\.\d+)?)/i);
  if (lowMatch) return `↓ ${lowMatch[1].replace(/\s+/g, "").trim()}`;

  return null;
}

export function deriveThresholdShortLabel(args: {
  title?: string | null;
  question?: string | null;
}): string | null {
  const title = asText(args.title);
  if (title && title.length < 30 && !/^will\s/i.test(title)) return title;

  const synth = synthesizeGroupItemTitle(args.question);
  if (synth) return synth;

  const q = asText(args.question);
  if (q) {
    const compact = compactOutcomeLabel(q);
    if (compact && compact !== "-") return compact;
  }
  return null;
}

export function derivePolymarketGroupItemTitle(args: {
  groupItemTitle?: string | null;
  groupItemTitleSnake?: string | null;
  question?: string | null;
}): string | null {
  return (
    asText(args.groupItemTitle) ??
    asText(args.groupItemTitleSnake) ??
    synthesizeGroupItemTitle(args.question)
  );
}
