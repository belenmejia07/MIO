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

/** Base sin /api — las rutas de Karen viven en la raíz (:3001/claim, etc.) */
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
    return http(`/product/active?liveSessionId=${encodeURIComponent(liveSessionId)}`);
  },

  async claim(body: {
    productId: string;
    buyerId: string;
    liveSessionId: string;
  }): Promise<Order> {
    if (useMock()) return normalizeOrder(await mockApi.claim(body));
    const order = await http<Order>("/claim", {
      method: "POST",
      body: JSON.stringify(body),
    });
    return normalizeOrder(order);
  },

  async getOrder(id: string): Promise<Order> {
    if (useMock()) return normalizeOrder(await mockApi.getOrder(id));
    return normalizeOrder(await http<Order>(`/order/${id}`));
  },

  getPaymentInstructions(id: string): Promise<PaymentInstructions> {
    if (useMock()) return mockApi.getPaymentInstructions(id);
    return http(`/orders/${id}/payment-instructions`);
  },

  getFeed(liveId: string, since?: string): Promise<FeedResponse> {
    if (useMock()) return mockApi.getFeed(liveId, since);
    const q = since ? `?since=${encodeURIComponent(since)}` : "";
    return http(`/live/${liveId}/feed${q}`);
  },

  getQvacSuggestion(liveId: string): Promise<QvacSuggestionPayload | null> {
    if (useMock()) return mockApi.getQvacSuggestion(liveId);
    return http(`/live/${liveId}/qvac-suggestion`);
  },

  setActiveProduct(liveId: string, productId: string): Promise<Product> {
    if (useMock()) return mockApi.setActiveProduct(productId);
    return http(`/live/${liveId}/active-product`, {
      method: "POST",
      body: JSON.stringify({ productId }),
    });
  },
};
