import "dotenv/config";
import { Pool } from "pg";

const PRISMA_ONLY_PARAMS = [
  "connection_limit",
  "max_idle_connection_lifetime",
  "pool_timeout",
  "socket_timeout",
];

function pgConnectionString(raw) {
  const url = new URL(raw);
  for (const key of PRISMA_ONLY_PARAMS) {
    url.searchParams.delete(key);
  }
  if (url.searchParams.get("connect_timeout") === "0") {
    url.searchParams.delete("connect_timeout");
  }
  return url.toString();
}

const raw = process.env.DATABASE_URL;
if (!raw) {
  throw new Error("DATABASE_URL is required");
}

const pool = new Pool({ connectionString: pgConnectionString(raw) });

const CATALOG = [
  ["PRENDA-001", "camisa", "oxford", "Zara", "azul", "M", 15, "AVAILABLE", "https://mio.demo/catalog/camisa-zara-azul-oxford.jpg"],
  ["PRENDA-002", "camisa", "manga corta", "H&M", "azul", "S", 12, "AVAILABLE", "https://mio.demo/catalog/camisa-hm-azul-mc.jpg"],
  ["PRENDA-003", "pantalon", "slim", "Levi's", "negro", "32", 45, "AVAILABLE", "https://mio.demo/catalog/pantalon-levis-negro-slim.jpg"],
  ["PRENDA-004", "pantalon", "wide", "Zara", "beige", "38", 28, "AVAILABLE", "https://mio.demo/catalog/pantalon-zara-beige-wide.jpg"],
  ["PRENDA-005", "vestido", "midi", "Mango", "rojo", "M", 35, "AVAILABLE", "https://mio.demo/catalog/vestido-mango-rojo-midi.jpg"],
  ["PRENDA-006", "falda", "plisada", "Zara", "verde", "S", 22, "AVAILABLE", "https://mio.demo/catalog/falda-zara-verde-plisada.jpg"],
  ["PRENDA-007", "campera", "bomber", "Nike", "negra", "L", 60, "AVAILABLE", "https://mio.demo/catalog/campera-nike-negra-bomber.jpg"],
  ["PRENDA-008", "remera", "hoodie", "Adidas", "negra", "XL", 18, "AVAILABLE", "https://mio.demo/catalog/remera-adidas-negra-hoodie.jpg"],
  ["PRENDA-009", "remera", "cuello redondo", "Nike", "negra", "M", 50, "AVAILABLE", "https://mio.demo/catalog/remera-nike-negra-crew.jpg"],
  ["PRENDA-010", "blazer", "sastre", "Mango", "gris", "M", 55, "AVAILABLE", "https://mio.demo/catalog/blazer-mango-gris-sastre.jpg"],
];

async function main() {
  await pool.query(
    `TRUNCATE TABLE "Token", "Payment", "FeedEvent", "Order", "QvacSuggestion", "Product" RESTART IDENTITY CASCADE`,
  );

  for (const [id, type, subtype, brand, color, size, price, status, photoUrl] of CATALOG) {
    await pool.query(
      `INSERT INTO "Product" (id, type, subtype, brand, color, size, price, status, "photoUrl")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [id, type, subtype, brand, color, size, price, status, photoUrl],
    );
  }

  console.log(`[seed] ${CATALOG.length} prendas AVAILABLE`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
