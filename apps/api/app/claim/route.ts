import { json, options, readJson } from "@/lib/http";
import { isMockApi } from "@/lib/flags";
import { mockClaim } from "@/lib/mock/handlers";
import { claimProduct } from "@/lib/services/orders";
import type { ClaimRequest } from "@/lib/types";

export function OPTIONS() {
  return options();
}

export async function POST(request: Request) {
  const body = await readJson<ClaimRequest>(request);
  const result = isMockApi() ? mockClaim(body) : await claimProduct(body);
  return json(result.body, result.status);
}
