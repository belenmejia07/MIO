/**
 * Cola de claim: 2 POST /claim en paralelo al mismo producto.
 * Esperado: uno PENDING_PAYMENT, el otro QUEUED (no 409).
 * Si el primero no paga y vence la ventana, el QUEUED se promueve a PENDING_PAYMENT.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE = process.env.API_BASE_URL ?? "http://127.0.0.1:3001";
const PRODUCT_ID = process.env.PRODUCT_ID ?? "PRENDA-001";
const LIVE_SESSION_ID = "LIVE-CONCURRENCY";

const demoRoot = path.dirname(fileURLToPath(import.meta.url));
const apiRoot = path.join(demoRoot, "..", "apps", "api");
const require = createRequire(path.join(apiRoot, "package.json"));
const { Pool } = require("pg");

function fail(message, extra) {
  console.log("\nFAIL  claim-queue");
  console.log(`  ${message}`);
  if (extra) console.log(JSON.stringify(extra, null, 2));
  process.exitCode = 1;
}

function pass(summary) {
  console.log("\nPASS  claim-queue");
  console.log(summary);
}

async function jsonRequest(method, urlPath, body) {
  const response = await fetch(`${BASE}${urlPath}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { status: response.status, json };
}

function resetDemo() {
  return new Promise((resolve, reject) => {
    const child = spawn("npm", ["run", "demo:reset"], {
      cwd: apiRoot,
      shell: true,
      stdio: "inherit",
    });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`demo:reset exited ${code}`));
    });
  });
}

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(apiRoot, ".env");
  const text = fs.readFileSync(envPath, "utf8");
  const line = text.split(/\r?\n/).find((row) => row.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL missing");
  return line.slice("DATABASE_URL=".length).replace(/^"|"$/g, "");
}

function pgUrl(raw) {
  const url = new URL(raw);
  for (const key of ["connection_limit", "max_idle_connection_lifetime", "pool_timeout", "socket_timeout"]) {
    url.searchParams.delete(key);
  }
  if (url.searchParams.get("connect_timeout") === "0") url.searchParams.delete("connect_timeout");
  return url.toString();
}

async function expireWindow(orderId) {
  const pool = new Pool({ connectionString: pgUrl(databaseUrl()) });
  try {
    await pool.query(`UPDATE "Order" SET "expiresAt" = NOW() - INTERVAL '5 seconds' WHERE id = $1`, [orderId]);
  } finally {
    await pool.end();
  }
}

async function main() {
  console.log(`API ${BASE}  product ${PRODUCT_ID}`);
  await resetDemo();

  const claims = [
    { productId: PRODUCT_ID, buyerId: "BUYER-A", liveSessionId: LIVE_SESSION_ID },
    { productId: PRODUCT_ID, buyerId: "BUYER-B", liveSessionId: LIVE_SESSION_ID },
  ];

  console.log("POST /claim x2 (Promise.all)…");
  const results = await Promise.all(claims.map((body) => jsonRequest("POST", "/claim", body)));
  results.forEach((result, index) => {
    console.log(`  ${claims[index].buyerId}: HTTP ${result.status} ${result.json?.status ?? result.json?.error}`);
  });

  if (results.some((result) => result.status === 409)) {
    fail("el segundo claim no debe devolver 409 cuando hay cola", {
      bodies: results.map((result) => result.json),
    });
    return;
  }

  const orders = results.map((result) => result.json);
  if (orders.length !== 2 || orders.some((order) => !order?.id)) {
    fail("se esperaban 2 órdenes 200", { bodies: orders });
    return;
  }

  const pending = orders.find((order) => order.status === "PENDING_PAYMENT");
  const queued = orders.find((order) => order.status === "QUEUED");
  if (!pending || !queued) {
    fail("se esperaba 1 PENDING_PAYMENT y 1 QUEUED", { bodies: orders });
    return;
  }

  console.log(`PENDING ${pending.id} (${pending.buyerId})  QUEUED ${queued.id} (${queued.buyerId})`);
  console.log("forzar vencimiento de la ventana del primero…");
  await expireWindow(pending.id);

  const afterPending = await jsonRequest("GET", `/order/${pending.id}`);
  const afterQueued = await jsonRequest("GET", `/order/${queued.id}`);
  console.log(`GET pending → ${afterPending.json?.status}`);
  console.log(`GET queued  → ${afterQueued.json?.status}`);

  if (afterPending.json?.status !== "EXPIRED") {
    fail("el primero debía pasar a EXPIRED", { afterPending: afterPending.json });
    return;
  }
  if (afterQueued.json?.status !== "PENDING_PAYMENT") {
    fail("el QUEUED debía promoverse a PENDING_PAYMENT", { afterQueued: afterQueued.json });
    return;
  }

  pass(
    `  ${pending.buyerId} ${pending.id} PENDING_PAYMENT → EXPIRED\n` +
      `  ${queued.buyerId} ${queued.id} QUEUED → PENDING_PAYMENT`,
  );

  const feed = await jsonRequest("GET", `/live/${LIVE_SESSION_ID}/feed`);
  console.log("\nGET /live/" + LIVE_SESSION_ID + "/feed");
  console.log(JSON.stringify(feed.json, null, 2));
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
