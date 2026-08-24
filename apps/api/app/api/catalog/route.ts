import { json, options } from "@/lib/http";
import { getCatalog } from "@/lib/services/catalog";

export const dynamic = "force-dynamic";

export function OPTIONS() {
  return options();
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const all = params.get("all") === "true";
  const status = params.get("status");
  try {
    return json(await getCatalog({ status, all }));
  } catch (error) {
    console.error(error);
    return json({ error: "INTERNAL_ERROR" }, 500);
  }
}
