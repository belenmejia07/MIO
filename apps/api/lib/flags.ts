function envFlag(name: string, defaultValue: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return defaultValue;
  return raw === "true" || raw === "1";
}

/** Fase 1: JSON fijo. Fase 2: Prisma. Default true para el checkpoint de hora 6. */
export function isMockApi(): boolean {
  return envFlag("MOCK_API", true);
}

export function isMockWdk(): boolean {
  return envFlag("MOCK_WDK", true);
}

export function isMockQvac(): boolean {
  return envFlag("MOCK_QVAC", true);
}

export function sellerWalletAddress(): string {
  return process.env.SELLER_WALLET_ADDRESS ?? "0x0000000000000000000000000000000000000000";
}

export function paymentNetwork(): string {
  return process.env.PAYMENT_NETWORK ?? "sepolia";
}

export function paymentToken(): string {
  return process.env.PAYMENT_TOKEN ?? "USDT";
}
