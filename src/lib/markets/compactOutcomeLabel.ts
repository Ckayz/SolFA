// Shared utility for shortening full question text into clean outcome labels.
// Used by both the markets table (client-side) and /api/outcome-labels (server-side).

/** Strip surrounding quotes, brackets, and excess whitespace */
export function normalizeOutcomeText(input: string | null | undefined): string {
  return String(input ?? "")
    .trim()
    .replace(/^[\s"'`([{]+/, "")
    .replace(/[\s"'`)\]}!?.,:;]+$/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Strip leading articles ("the", "a", "an") from a label */
function stripLeadingArticle(s: string): string {
  return s.replace(/^(?:the|a|an)\s+/i, "");
}

function compactExtractedEntityLabel(
  input: string,
  opts?: { stripLeadingTheOnly?: boolean },
): string {
  const raw = String(input ?? "").trim();
  let value = normalizeOutcomeText(input);
  if (!value) return "";

  value = opts?.stripLeadingTheOnly
    ? value.replace(/^the\s+/i, "")
    : stripLeadingArticle(value);

  if (raw.includes("(") && !value.includes(")") && value.length < 40) {
    value = `${value})`;
  }

  if (value.length > 40) {
    value = value.replace(/\s+\([^)]*\)?$/, "");
  }
  if (value.length > 40) {
    value = value.replace(/\bof the\b/i, "of");
  }

  return value.slice(0, 40);
}

const ORDINAL_WORD_TO_SUFFIX: Record<string, string> = {
  first: "1st",
  second: "2nd",
  third: "3rd",
  fourth: "4th",
  fifth: "5th",
  sixth: "6th",
  seventh: "7th",
  eighth: "8th",
  ninth: "9th",
  tenth: "10th",
};

function compactRankOutcomeLabel(text: string): string | null {
  const normalized = normalizeOutcomeText(text).toLowerCase();
  if (!normalized) return null;

  const ordinalNumberMatch = normalized.match(
    /\b(\d+(?:st|nd|rd|th))\s*place\b/i,
  );
  if (ordinalNumberMatch?.[1]) {
    return ordinalNumberMatch[1].toLowerCase();
  }

  const ordinalWordMatch = normalized.match(
    /\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\s*place\b/i,
  );
  if (ordinalWordMatch?.[1]) {
    return ORDINAL_WORD_TO_SUFFIX[ordinalWordMatch[1].toLowerCase()] ?? null;
  }

  const topMatch = normalized.match(/\btop\s+(\d+)\b/i);
  if (topMatch?.[1]) return `Top ${topMatch[1]}`;

  const roundMatch = normalized.match(/\bround\s+(\d+)\b/i);
  if (roundMatch?.[1]) return `Round ${roundMatch[1]}`;

  const halfMatch = normalized.match(/\b(first|second)\s+half\b/i);
  if (halfMatch?.[1]) {
    const half = halfMatch[1].toLowerCase();
    return half === "first" ? "1st Half" : "2nd Half";
  }

  return null;
}

function compactTimelineOutcomeLabel(text: string): string | null {
  const normalized = normalizeOutcomeText(text);
  if (!normalized) return null;

  const dateMatch = normalized.match(
    /\b(?:by|before|after|on)\s+((?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*\d*(?:\s*,?\s*\d{4})?|\d{4}))\b/i,
  );
  if (dateMatch?.[1]) {
    return dateMatch[1].trim();
  }

  const rateMoveMatch = normalized.match(
    /\b(increase|decrease|cut|hike)\s+(?:interest\s+rates?\s+)?by\s+(\d+(?:\.\d+)?)\s*(bp|bps|basis points?)\b/i,
  );
  if (rateMoveMatch?.[1] && rateMoveMatch?.[2]) {
    const direction = rateMoveMatch[1].toLowerCase();
    const amount = rateMoveMatch[2];
    const suffix =
      direction === "increase" || direction === "hike" ? "hike" : "cut";
    return `${amount} bps ${suffix}`;
  }

  return null;
}

function compactCompetitiveOutcomeLabel(text: string): string | null {
  const normalized = normalizeOutcomeText(text);
  if (!normalized) return null;

  const subjectGainMostMatch = normalized.match(
    /^will\s+(.+?)\s+gain\s+the\s+most\b/i,
  );
  if (subjectGainMostMatch?.[1]) {
    return compactExtractedEntityLabel(subjectGainMostMatch[1], {
      stripLeadingTheOnly: true,
    });
  }

  const subjectBeCompetitiveMatch = normalized.match(
    /^will\s+(.+?)\s+be\s+(?:the\s+)?(?:largest|biggest|smallest|best|top)\b/i,
  );
  if (subjectBeCompetitiveMatch?.[1]) {
    return stripLeadingArticle(subjectBeCompetitiveMatch[1]).slice(0, 40);
  }

  const subjectBeChampionMatch = normalized.match(
    /^will\s+(.+?)\s+be\s+(?:the\s+)?(?:\d{4}\s+)?(?:.+?\s+)?(?:champion|winner)\b/i,
  );
  if (subjectBeChampionMatch?.[1]) {
    return stripLeadingArticle(subjectBeChampionMatch[1]).slice(0, 40);
  }

  return null;
}

function compactVenueOrTickerOutcomeLabel(text: string): string | null {
  const normalized = normalizeOutcomeText(text);
  if (!normalized) return null;

  const meetNextLocationMatch = normalized.match(
    /^will\s+.+?\s+meet\s+next\s+in\s+(.+?)(?:\?|$)/i,
  );
  if (meetNextLocationMatch?.[1]) {
    return stripLeadingArticle(meetNextLocationMatch[1]).slice(0, 40);
  }

  if (/^will\s+.+?\s+not\s+meet(?:\?|$)/i.test(normalized)) {
    return "No meeting";
  }

  const publicTickerMatch = normalized.match(
    /^will\s+.+?\s+public\s+ticker\s+be\s+(.+?)(?:\?|$)/i,
  );
  if (publicTickerMatch?.[1]) {
    const ticker = stripLeadingArticle(publicTickerMatch[1]).trim();
    if (/^another\s+ticker$/i.test(ticker)) return "Other";
    return ticker.slice(0, 40);
  }

  return null;
}

function compactCountBucketOutcomeLabel(text: string): string | null {
  const normalized = normalizeOutcomeText(text);
  if (!normalized) return null;

  const leadingPlusMatch = normalized.match(
    /^will\s+(\d+)\s+or\s+more\s+.+?\s+happen\b/i,
  );
  if (leadingPlusMatch?.[1]) return `${leadingPlusMatch[1]}+`;

  const leadingZeroMatch = normalized.match(/^will\s+no\s+.+?\s+happen\b/i);
  if (leadingZeroMatch) return "0";

  const leadingExactMatch = normalized.match(/^will\s+(\d+)\s+.+?\s+happen\b/i);
  if (leadingExactMatch?.[1]) return leadingExactMatch[1];

  const actionPlusMatch = normalized.match(
    /^will\s+.+?\s+(?:strike|attack|visit|invade|occupy|capture|reach|hit)\s+(\d+)\s+or\s+more\b/i,
  );
  if (actionPlusMatch?.[1]) return `${actionPlusMatch[1]}+`;

  const actionExactMatch = normalized.match(
    /^will\s+.+?\s+(?:strike|attack|visit|invade|occupy|capture|reach|hit)\s+(\d+)\b/i,
  );
  if (actionExactMatch?.[1]) return actionExactMatch[1];

  return null;
}

const TEMPERATURE_NUMBER_PATTERN = String.raw`[-+]?\d[\d,]*(?:\.\d+)?`;
const TEMPERATURE_UNIT_PATTERN = String.raw`(?:°\s*[CF]|degrees?\s*[CF])`;

function normalizeTemperatureUnit(value: string): string {
  const compact = String(value ?? "")
    .replace(/\s+/g, "")
    .toLowerCase();
  return compact.endsWith("c") ? "°C" : "°F";
}

export function compactTemperatureBucketOutcomeLabel(
  text: string | null | undefined,
): string | null {
  const normalized = normalizeOutcomeText(text);
  if (!normalized) return null;

  // Weather buckets carry the meaningful outcome before the deadline date.
  const rangeMatch = normalized.match(
    new RegExp(
      String.raw`\bbe\s+between\s+(${TEMPERATURE_NUMBER_PATTERN})\s*(?:${TEMPERATURE_UNIT_PATTERN})?\s*(?:-|–|to|and)\s*(${TEMPERATURE_NUMBER_PATTERN})\s*(${TEMPERATURE_UNIT_PATTERN})\b`,
      "i",
    ),
  );
  if (rangeMatch?.[1] && rangeMatch?.[2] && rangeMatch?.[3]) {
    const low = rangeMatch[1].replace(/\s+/g, "");
    const high = rangeMatch[2].replace(/\s+/g, "");
    const unit = normalizeTemperatureUnit(rangeMatch[3]);
    return `${low}-${high}${unit}`.slice(0, 40);
  }

  const endpointMatch = normalized.match(
    new RegExp(
      String.raw`\bbe\s+(${TEMPERATURE_NUMBER_PATTERN})\s*(${TEMPERATURE_UNIT_PATTERN})\s+or\s+(less\s+than|more\s+than|below|lower|under|less|higher|above|over|more)\b`,
      "i",
    ),
  );
  if (endpointMatch?.[1] && endpointMatch?.[2] && endpointMatch?.[3]) {
    const number = endpointMatch[1].replace(/\s+/g, "");
    const unit = normalizeTemperatureUnit(endpointMatch[2]);
    const direction = endpointMatch[3].toLowerCase();
    const suffix = ["less than", "below", "lower", "under", "less"].includes(
      direction,
    )
      ? "or below"
      : "or higher";
    return `${number}${unit} ${suffix}`.slice(0, 40);
  }

  const exactMatch = normalized.match(
    new RegExp(
      String.raw`\bbe\s+(${TEMPERATURE_NUMBER_PATTERN})\s*(${TEMPERATURE_UNIT_PATTERN})(?:\s+(?:on|by|before|after|in|at|for|during)\b|[?!.]|$)`,
      "i",
    ),
  );
  if (exactMatch?.[1] && exactMatch?.[2]) {
    const number = exactMatch[1].replace(/\s+/g, "");
    const unit = normalizeTemperatureUnit(exactMatch[2]);
    return `${number}${unit}`.slice(0, 40);
  }

  return null;
}

function looksLikeOutcomeQuestion(text: string): boolean {
  const raw = String(text ?? "").trim();
  const normalized = normalizeOutcomeText(text);
  if (!raw && !normalized) return false;
  return (
    /^(?:will|who will|what will|how many)\b/i.test(normalized) ||
    raw.endsWith("?")
  );
}

export function compactPreviewOutcomeLabel(
  question: string | null | undefined,
): string {
  const raw = String(question ?? "").trim();
  if (!raw) return "-";

  const temperatureBucket = compactTemperatureBucketOutcomeLabel(raw);
  if (temperatureBucket) return temperatureBucket;

  const ranked = compactRankOutcomeLabel(raw);
  if (ranked) return ranked;

  const timeline = compactTimelineOutcomeLabel(raw);
  if (timeline) return timeline;

  return compactOutcomeLabel(raw);
}

export function normalizeStoredOutcomeLabelForDisplay(
  label: string | null | undefined,
): string {
  const raw = String(label ?? "").trim();
  if (!raw) return "";
  if (!looksLikeOutcomeQuestion(raw)) return raw;

  const normalize = (value: string) =>
    normalizeOutcomeText(value).toLowerCase();
  const previewCompacted = compactPreviewOutcomeLabel(raw);

  const compacted = compactOutcomeLabel(raw);
  const compactedIsDeadlineLabel = /^(?:by|before|after|on)\s+/i.test(
    compacted,
  );
  if (
    compactedIsDeadlineLabel &&
    previewCompacted &&
    previewCompacted !== "-" &&
    normalize(previewCompacted) !== normalize(raw)
  ) {
    return previewCompacted;
  }

  if (
    compacted &&
    compacted !== "-" &&
    normalize(compacted) !== normalize(raw)
  ) {
    return compacted;
  }

  if (
    previewCompacted &&
    previewCompacted !== "-" &&
    normalize(previewCompacted) !== normalize(raw)
  ) {
    return previewCompacted;
  }

  return raw;
}

/**
 * Extract a short, meaningful label from a question string using regex patterns.
 * E.g. "Will Trump nominate Kevin Warsh as Fed Chair?" → "Kevin Warsh"
 *      "Will the value be above $50,000?" → "above $50,000"
 *      "Khamenei out as Supreme Leader of Iran" → "Yes"
 */
export function compactOutcomeLabel(
  question: string | null | undefined,
): string {
  const raw = String(question ?? "").trim();
  if (!raw) return "-";
  const text = normalizeOutcomeText(raw);
  if (!text) return raw;

  const temperatureBucket = compactTemperatureBucketOutcomeLabel(text);
  if (temperatureBucket) return temperatureBucket;

  const countBucket = compactCountBucketOutcomeLabel(text);
  if (countBucket) return countBucket;

  const venueOrTicker = compactVenueOrTickerOutcomeLabel(text);
  if (venueOrTicker) return venueOrTicker;

  // Comparator patterns: "above $50,000", "below 3.5%", etc.
  const comparatorMatch = text.match(
    /\b(above|below|over|under|at least|at most|more than|less than)\s+([$€£]?\s*[-+]?\d[\d,]*(?:\.\d+)?(?:%|[kKmMbB])?)/i,
  );
  if (comparatorMatch) {
    const comparator = comparatorMatch[1]?.toLowerCase().trim();
    const value = comparatorMatch[2]?.replace(/\s+/g, " ").trim();
    if (comparator && value) return `${comparator} ${value}`.slice(0, 40);
  }

  // Reverse comparator: "$71,250 or above", "$50,000 or below" (Kalshi format)
  const reverseComparatorMatch = text.match(
    /([$€£]?\s*[-+]?\d[\d,]*(?:\.\d+)?(?:%|[kKmMbB])?)\s+or\s+(above|below|more|less|higher|lower)/i,
  );
  if (reverseComparatorMatch) {
    const value = reverseComparatorMatch[1]?.replace(/\s+/g, "").trim();
    const dir = reverseComparatorMatch[2]?.toLowerCase().trim();
    if (value && dir)
      return `${dir === "more" || dir === "higher" ? "above" : dir === "less" || dir === "lower" ? "below" : dir} ${value}`.slice(
        0,
        40,
      );
  }

  const competitive = compactCompetitiveOutcomeLabel(text);
  if (competitive) return competitive;

  // "Will X be the nominee/candidate?" → X
  const nomineeMatch = text.match(
    /^will\s+(.+?)\s+be\s+.+?\b(?:nominee|candidate)\b/i,
  );
  if (nomineeMatch) {
    const nominee = normalizeOutcomeText(nomineeMatch[1]);
    if (nominee) return stripLeadingArticle(nominee).slice(0, 40);
  }

  // "Will Y nominate/appoint X as Z?" → X
  const nominateMatch = text.match(
    /^will\s+.+?\s+(?:nominate|appoint|pick|choose|select)\s+(.+?)(?:\s+as\b|[?!.]|$)/i,
  );
  if (nominateMatch) {
    const nominee = normalizeOutcomeText(nominateMatch[1]);
    if (nominee) return stripLeadingArticle(nominee).slice(0, 40);
  }

  // "Will X win Y?" → X
  const winMatch = text.match(/^will\s+(.+?)\s+win\b/i);
  if (winMatch) {
    const subject = normalizeOutcomeText(winMatch[1]);
    if (subject) return stripLeadingArticle(subject).slice(0, 40);
  }

  // "Will X beat/defeat Y?" → X
  const beatMatch = text.match(/^will\s+(.+?)\s+(?:beat|defeat|eliminate)\b/i);
  if (beatMatch) {
    const subject = normalizeOutcomeText(beatMatch[1]);
    if (subject) return stripLeadingArticle(subject).slice(0, 40);
  }

  // "Will there be X in/by/before Y?" → X (e.g., "no change in Fed rate" → "No change")
  const willThereBeMatch = text.match(
    /^will\s+there\s+be\s+(.+?)(?:\s+(?:in|by|before|after|during|for|on)\s+.{3,}|[?!.]|$)/i,
  );
  if (willThereBeMatch) {
    let what = normalizeOutcomeText(willThereBeMatch[1]);
    if (what) {
      what = stripLeadingArticle(what);
      what = what.charAt(0).toUpperCase() + what.slice(1);
      return what.slice(0, 40);
    }
  }

  // "Will X be the leader/president/... of Y end of 2026?" → X
  // Keep these candidate-style outcome markets from collapsing to generic
  // binary labels just because they contain a trailing phrase like "end of 2026".
  const roleHolderMatch = text.match(
    /^will\s+(.+?)\s+be\s+(?:the\s+)?(?:leader|president|prime\s+minister|chancellor|mayor|governor|head\s+of\s+state)\b/i,
  );
  if (roleHolderMatch) {
    const subject = normalizeOutcomeText(roleHolderMatch[1]);
    if (subject) return stripLeadingArticle(subject).slice(0, 40);
  }

  // "Will X be verbed?" → extract subject X (e.g., "Will Strategy(MicroStrategy) be added" → "Strategy(MicroStrategy)")
  const beVerbedMatch = text.match(/^will\s+(.+?)\s+be\s+\w+ed\b/i);
  if (beVerbedMatch) {
    // Use trim instead of normalizeOutcomeText to preserve balanced parens in names
    const subject = stripLeadingArticle(beVerbedMatch[1]?.trim() ?? "");
    if (subject) return subject.slice(0, 40);
  }

  // "Will X be between 28-29°F on Y?" → "28-29°F" (range values in weather/price markets)
  const betweenMatch = text.match(
    /^will\s+.+?\s+be\s+between\s+([-+]?\d[\d,]*(?:\.\d+)?\s*[-–]\s*[-+]?\d[\d,]*(?:\.\d+)?\s*(?:°[CF]|%|[kKmMbB])?)(?:\s|[?!.,;:]|$)/i,
  );
  if (betweenMatch) {
    const value = betweenMatch[1]?.replace(/\s+/g, "").trim();
    if (value) return value.slice(0, 40);
  }

  // "Will X be [numeric value with unit]?" → extract value (e.g., "15°C", "$50,000", "3.5%")
  // Handles weather temperature markets, price-level questions, etc.
  const beNumericMatch = text.match(
    /^will\s+.+?\s+be\s+([$€£]?\s*[-+]?\d[\d,]*(?:\.\d+)?\s*(?:°[CF]|%|[kKmMbB])?)(?:\s|[?!.,;:]|$)/i,
  );
  if (beNumericMatch) {
    const value = beNumericMatch[1]?.replace(/\s+/g, "").trim();
    if (value) return value.slice(0, 40);
  }

  // "Will X reach/dip to $Y?" → "reach $Y" / "dip to $Y" (price-action labels for multi-outcome events)
  // (?:\([^)]*\)\s*)? handles optional qualifiers like (HIGH), (LOW) between verb and price
  const priceActionMatch = text.match(
    /^will\s+.+?\s+(reach|hit|dip\s+to|drop\s+to|fall\s+to|rise\s+to|exceed|surpass|break)\s+(?:\([^)]*\)\s*)?([$€£]?\s*[-+]?\d[\d,]*(?:\.\d+)?(?:%|[kKmMbB])?)/i,
  );
  if (priceActionMatch) {
    const verb = priceActionMatch[1]?.toLowerCase().replace(/\s+/g, " ").trim();
    const value = priceActionMatch[2]?.replace(/\s+/g, "").trim();
    if (verb && value) return `${verb} ${value}`.slice(0, 40);
  }

  // "Will X reach/hit/exceed Y?" without a recognizable price value → "Yes"
  if (/^will\s+.+?\s+(?:reach|hit|exceed|surpass|break)\b/i.test(text)) {
    return "Yes";
  }

  // "Will X fall/collapse/rise/change/end by Y?" → "Yes"
  const stateChangeMatch = text.match(
    /^will\s+.+?\s+(fall|collapse|rise|crash|end|close|change|fail|default|recover|surge|drop|decline)\b/i,
  );
  if (stateChangeMatch) return "Yes";

  // "Will X happen/occur/announce/take place?" → "Yes" (binary event actions)
  if (
    /^will\s+.+?\s+(?:happen|occur|announce|take\s+place|be\s+held|sign|launch|release|approve|ban|pass|veto|resign|fire|hire|acquire|buy|purchase|annex)\b/i.test(
      text,
    )
  ) {
    return "Yes";
  }

  // "X out as/of Y" → "Yes" (binary event title used as outcome)
  if (/\bout\s+(?:as|of|from)\b/i.test(text)) {
    return "Yes";
  }

  // Extract temporal deadline as label: "X by March 2" → "By March 2"
  // Works for both "Will X by date" and "X ceasefire by date" patterns
  const byDateMatch = text.match(
    /\b(by|before|after|on)\s+((?:jan\w*|feb\w*|mar\w*|apr\w*|may|june?|july?|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\s*\d*(?:\s*,?\s*\d{4})?|\d{4})/i,
  );
  if (byDateMatch) {
    const prep =
      byDateMatch[1].charAt(0).toUpperCase() +
      byDateMatch[1].slice(1).toLowerCase();
    const date = byDateMatch[2].trim();
    return `${prep} ${date}`.slice(0, 40);
  }

  // "X to win Y" → X (e.g., "Spain to win the 2026 FIFA World Cup")
  const toWinMatch = text.match(/^(.+?)\s+to\s+win\b/i);
  if (toWinMatch) {
    const subject = normalizeOutcomeText(toWinMatch[1]);
    if (subject) return stripLeadingArticle(subject).slice(0, 40);
  }

  // Final cleanup: strip leading article from short labels
  const cleaned = stripLeadingArticle(text);

  // Fallback: truncate to 40 chars
  return cleaned.slice(0, 40);
}
