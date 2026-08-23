import type {
  FeedResponse,
  Order,
  PaymentInstructions,
  Product,
  QvacSuggestionPayload,
} from "./types";
import { mockApi } from "./mockApi";
import { normalizeOrder } from "./normalize";

const useMock = () => process.env.NEXT_PUBLIC_USE_API_MOCK !== "false";

/**
 * Base host (:3001). Rutas van bajo /api/ (aliases de Karen) y también
 * existen en raíz; preferimos /api/ para alinear con Luna/Mateo.
 */
function baseUrl() {
  const raw = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";
  return raw.replace(/\/api\/?$/, "").replace(/\/$/, "");
}

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new Error(
      (body as { error?: string }).error ?? res.statusText,
    ) as Error & { status: number };
    err.status = res.status;
    throw err;
  }
  if (res.status === 204) return null as T;
  return res.json() as Promise<T>;
}

export const api = {
  getActiveProduct(liveSessionId: string): Promise<Product> {
    if (useMock()) return mockApi.getActiveProduct(liveSessionId);
    return http(
      `/api/product/active?liveSessionId=${encodeURIComponent(liveSessionId)}`,
    );
  },

  async claim(body: {
    productId: string;
    buyerId: string;
    liveSessionId: string;
  }): Promise<Order> {
    if (useMock()) return normalizeOrder(await mockApi.claim(body));
    const order = await http<Order>("/api/claim", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return normalizeOrder(order);
  },

  async getOrder(id: string): Promise<Order> {
    if (useMock()) return normalizeOrder(await mockApi.getOrder(id));
    return normalizeOrder(await http<Order>(`/api/order/${id}`));
  },

  getPaymentInstructions(id: string): Promise<PaymentInstructions> {
    if (useMock()) return mockApi.getPaymentInstructions(id);
    return http(`/api/orders/${id}/payment-instructions`);
  },

  getFeed(liveId: string, since?: string): Promise<FeedResponse> {
    if (useMock()) return mockApi.getFeed(liveId, since);
    const q = since ? `?since=${encodeURIComponent(since)}` : "";
    return http(`/api/live/${liveId}/feed${q}`);
  },

  getQvacSuggestion(liveId: string): Promise<QvacSuggestionPayload | null> {
    if (useMock()) return mockApi.getQvacSuggestion(liveId);
    return http(`/api/live/${liveId}/qvac-suggestion`);
  },

  setActiveProduct(liveId: string, productId: string): Promise<Product> {
    if (useMock()) return mockApi.setActiveProduct(productId);
    return http(`/api/live/${liveId}/active-product`, {
      method: "POST",
      body: JSON.stringify({ productId }),
    });
  },
};
