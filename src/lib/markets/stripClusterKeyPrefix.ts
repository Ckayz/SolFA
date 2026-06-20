export function stripClusterKeyPrefix(raw: string): string {
  let decoded = raw;
  decoded = decoded.replace(/%253A/gi, ":");
  decoded = decoded.replace(/%3A/gi, ":");
  return decoded.trim();
}
