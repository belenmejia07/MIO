import { getPrisma } from "@/lib/prisma";
import { toNumber } from "@/lib/serialize";

export type CatalogProduct = {
  product_id: string;
  category: string;
  subtype: string;
  color: string | null;
  brand: string | null;
  size: string | null;
  price: number;
  status: string;
  photo: string | null;
};

export async function getCatalog(options: {
  status: string | null;
  all: boolean;
}): Promise<{ products: CatalogProduct[] }> {
  const prisma = getPrisma();
  const where = options.all ? undefined : { status: options.status ?? "AVAILABLE" };

  const rows = await prisma.product.findMany({
    where,
    orderBy: { id: "asc" },
  });

  return {
    products: rows.map((row) => ({
      product_id: row.id,
      category: row.type,
      subtype: row.subtype ?? "",
      color: row.color,
      brand: row.brand,
      size: row.size,
      price: toNumber(row.price),
      status: row.status,
      photo: row.photoUrl,
    })),
  };
}
