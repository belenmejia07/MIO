export function toIso(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function toNumber(value: { toString(): string } | number | string): number {
  return typeof value === "number" ? value : Number(value);
}
