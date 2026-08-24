export function logTransition(
  entity: "ORDER" | "PRODUCT",
  id: string,
  from: string,
  to: string,
): void {
  console.log(`[${entity} ${id}] ${from} → ${to}`);
}
