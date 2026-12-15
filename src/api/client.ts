import type {
  Account,
  AuthSession,
  Category,
  Conversation,
  IdentityVerificationStatus,
  ListingReport,
  ListingReportReason,
  MarketplaceOrder,
  Product,
  SellerProfile,
  UserProfile,
} from "../types";
import type { UploadImagesResponse } from "./images";

function isProfile(value: UserProfile): boolean {
  return value != null && typeof value.firstName === "string" &&
    typeof value.lastName === "string" && typeof value.email === "string" &&
    (value.phone === undefined || typeof value.phone === "string") &&
    (value.city === undefined || typeof value.city === "string") &&
    (value.bio === undefined || typeof value.bio === "string");
}

export class ApiError extends Error {
  readonly status: number;
  readonly responseBody: string;

  constructor(status: number, responseBody: string) {
    super(`API request failed with status ${status}`);
    this.name = "ApiError";
    this.status = status;
    this.responseBody = responseBody;
  }
}

export type ProductFilterParams = {
  query?: string;
  category?: string;
  city?: string;
  maxDistance?: number;
  /** Buyer location, so the backend can calculate the distance in km (work item 517) */
  lat?: number;
  lon?: number;
  minPrice?: number;
  maxPrice?: number;
  state?: string;
  sort?: string;
};

const IDENTITY_VERIFICATION_STATUSES: IdentityVerificationStatus[] = [
  "not_submitted",
  "pending",
  "verified",
  "rejected",
];

export function createApiClient(
  baseUrl: string,
  fetchRequest: typeof fetch = fetch,
  auth: { getToken: () => string | null; onUnauthorized: (token: string) => void } = {
    getToken: () => null,
    onUnauthorized: () => {},
  },
) {
  const base = baseUrl.replace(/\/+$/, "");

  async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
    if (!path || path.startsWith("/") || path.split("/").some((part) => part === "..")) {
      throw new Error("API paths must be relative to the API base URL");
    }

    const headers = new Headers(options.headers);
    const publicAccountRequest = [
      "accounts/login",
      "accounts/register",
      "accounts/forgot-password",
      "accounts/reset-password",
    ].includes(path);
    const storedToken = publicAccountRequest || /^sellers\/\d+$/.test(path) ? null : auth.getToken();
    if (storedToken && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${storedToken}`);
    }
    if (!headers.has("Accept")) {
      headers.set("Accept", "application/json");
    }
    if (options.body && typeof options.body === "string" && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetchRequest(`${base}/${path}`, { ...options, headers });
    const body = await response.text();

    if (!response.ok) {
      const authorization = headers.get("Authorization");
      if (response.status === 401 && authorization?.startsWith("Bearer ")) {
        auth.onUnauthorized(authorization.slice("Bearer ".length));
      }
      throw new ApiError(response.status, body);
    }

    if (!body.trim()) {
      return undefined as T;
    }

    try {
      return JSON.parse(body) as T;
    } catch {
      throw new Error("API returned an invalid JSON response");
    }
  }

  return {
    request,

    // Health Check / System Status API
    checkHealth: () =>
      request<{
        status: string;
        server?: string;
        timestamp?: string;
        uptime?: string;
        version?: string;
        checks?: Array<{ name: string; status: string }>;
      }>("health", { method: "GET" }),

    login: (email: string, password: string) =>
      request<AuthSession>("accounts/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      }),

    register: (username: string, email: string, password: string) =>
      request<Account>("accounts/register", {
        method: "POST",
        body: JSON.stringify({ username, email, password }),
      }),

    getCurrentAccount: async (token: string) => {
      const account = await request<Account>("accounts/me", {
        method: "GET",
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!account || typeof account.id !== "number" || typeof account.username !== "string" ||
          typeof account.email !== "string" || typeof account.isVerified !== "boolean" ||
          typeof account.createdAt !== "string" || !Number.isFinite(Date.parse(account.createdAt)) ||
          typeof account.role !== "string") {
        throw new Error("API returned an invalid account.");
      }
      if (account.identityVerificationStatus !== undefined &&
          !IDENTITY_VERIFICATION_STATUSES.includes(account.identityVerificationStatus)) {
        throw new Error("API returned an invalid identity verification status.");
      }
      if (account.identityDocumentUploadEnabled !== undefined &&
          typeof account.identityDocumentUploadEnabled !== "boolean") {
        throw new Error("API returned an invalid identity upload setting.");
      }
      return {
        ...account,
        identityVerificationStatus: account.identityVerificationStatus ?? "not_submitted",
        identityDocumentUploadEnabled: account.identityDocumentUploadEnabled ?? false,
      };
    },

    uploadIdentityDocument: async (file: File) => {
      const formData = new FormData();
      formData.append("file", file);
      const result = await request<{ status: IdentityVerificationStatus }>(
        "accounts/me/identity-document",
        { method: "POST", body: formData },
      );
      if (!result || !IDENTITY_VERIFICATION_STATUSES.includes(result.status) ||
          result.status !== "pending") {
        throw new Error("API returned an invalid ID upload status.");
      }
      return result;
    },

    forgotPassword: (email: string) =>
      request<{ message: string }>("accounts/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      }),

    resetPassword: (token: string, newPassword: string) =>
      request<{ message: string }>("accounts/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, newPassword }),
      }),

    // Categories API
    getCategories: () => request<Category[]>("categories", { method: "GET" }),

    // Products API
    getProducts: (params?: ProductFilterParams) => {
      const search = new URLSearchParams();
      if (params?.query) search.set("q", params.query);
      if (params?.category) search.set("category", params.category);
      if (params?.city) search.set("city", params.city);
      if (params?.lat != null) search.set("lat", String(params.lat));
      if (params?.lon != null) search.set("lon", String(params.lon));
      if (params?.maxDistance != null) search.set("maxDistance", String(params.maxDistance));
      if (params?.minPrice != null) search.set("minPrice", String(params.minPrice));
      if (params?.maxPrice != null) search.set("maxPrice", String(params.maxPrice));
      if (params?.state) search.set("state", params.state);
      if (params?.sort) search.set("sort", params.sort);
      const queryStr = search.toString();
      return request<Product[]>(`products${queryStr ? `?${queryStr}` : ""}`, { method: "GET" });
    },

    getProductById: (id: number | string) =>
      request<Product>(`products/${id}`, { method: "GET" }),

    createProduct: (product: Partial<Product>) =>
      request<Product>("products", {
        method: "POST",
        body: JSON.stringify(product),
      }),

    updateProduct: (product: Partial<Product> & { id: number }) =>
      request<Product>(`products/${product.id}`, {
        method: "PUT",
        body: JSON.stringify(product),
      }),

    deleteProduct: (id: number | string, permanent = false) =>
      request<{ success: boolean; softDeleted?: boolean; status?: string }>(
        `products/${id}${permanent ? "?permanent=true" : ""}`,
        { method: "DELETE" },
      ),

    softDeleteProduct: (id: number | string) =>
      request<{ success: boolean; softDeleted: boolean; status: string }>(
        `products/${id}/soft-delete`,
        { method: "PATCH" },
      ),

    markAsSold: (id: number | string) =>
      request<Product>(`products/${id}/sold`, { method: "PATCH" }),

    boostProduct: (id: number | string, boosted = true) =>
      request<Product>(`products/${id}/boost`, {
        method: "PATCH",
        body: JSON.stringify({ boosted }),
      }),

    updateProductStatus: (
      id: number | string,
      status: "active" | "reserved" | "sold" | "archived" | "draft",
    ) =>
      request<Product>(`products/${id}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }),

    addBid: (productId: number | string, amount: number, bidderName?: string, maxAmount?: number) =>
      request<{
        id: string;
        bidderName: string;
        amount: number;
        time: string;
        status?: string;
        outbidNotificationSent?: boolean;
        autoBidTriggered?: boolean;
        leadingBidAmount?: number;
      }>(`products/${productId}/bids`, {
        method: "POST",
        body: JSON.stringify({ amount, bidderName, ...(maxAmount != null ? { maxAmount } : {}) }),
      }),

    // Media / Photo Upload API
    uploadImages: (files: File[]) => {
      const formData = new FormData();
      for (const file of files) {
        formData.append("files", file);
      }
      return request<UploadImagesResponse>("images/upload", {
        method: "POST",
        body: formData,
      });
    },

    createListingReport: (listingId: number, reason: ListingReportReason) =>
      request<ListingReport>("reports", {
        method: "POST",
        body: JSON.stringify({ listingId, reason }),
      }),

    getListingReports: () => request<ListingReport[]>("reports", { method: "GET" }),

    markListingReportReviewed: (reportId: number, reviewMessage: string) =>
      request<{ status: "reviewed"; notificationSent: boolean }>(
        `reports/${reportId}/review`,
        { method: "POST", body: JSON.stringify({ reviewMessage }) },
      ),

    createOrder: (listingId: number) =>
      request<MarketplaceOrder>("orders", {
        method: "POST",
        body: JSON.stringify({ listingId }),
      }),

    // Conversations / Chat API
    getConversations: () => request<Conversation[]>("conversations", { method: "GET" }),

    getConversationById: (id: string) =>
      request<Conversation>(`conversations/${id}`, { method: "GET" }),

    startConversation: (listingId: number, initialMessage?: string, offerAmount?: number) =>
      request<Conversation>("conversations", {
        method: "POST",
        body: JSON.stringify({ listingId, initialMessage, offerAmount }),
      }),

    sendMessage: (
      conversationId: string,
      message: { text: string; sender?: "me" | "them"; offerAmount?: number },
    ) =>
      request<Conversation>(`conversations/${conversationId}/messages`, {
        method: "POST",
        body: JSON.stringify(message),
      }),

    updateOfferStatus: (
      conversationId: string,
      status: "accepted" | "rejected",
      amount?: number,
    ) =>
      request<Conversation>(`conversations/${conversationId}/offer`, {
        method: "PATCH",
        body: JSON.stringify({ status, amount }),
      }),

    // User / Account API
    getUserProfile: async () => {
      const profile = await request<UserProfile>("user/profile", { method: "GET" });
      if (!isProfile(profile)) throw new Error("API returned an invalid profile.");
      return profile;
    },

    updateUserProfile: async (profile: UserProfile) => {
      const updated = await request<UserProfile>("user/profile", {
        method: "PUT",
        body: JSON.stringify(profile),
      });
      if (!isProfile(updated)) throw new Error("API returned an invalid profile.");
      return updated;
    },

    getSellerProfile: async (id: number) => {
      if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid seller ID.");
      const seller = await request<SellerProfile>(`sellers/${id}`, { method: "GET" });
      if (!seller || typeof seller.name !== "string" || typeof seller.isVerified !== "boolean" ||
          typeof seller.joinedAt !== "string" || !Number.isFinite(Date.parse(seller.joinedAt)) ||
          typeof seller.city !== "string" || typeof seller.bio !== "string" ||
          (seller.rating !== null && (typeof seller.rating !== "number" ||
            !Number.isFinite(seller.rating) || seller.rating < 0 || seller.rating > 5)) ||
          !Number.isSafeInteger(seller.reviewCount) || seller.reviewCount < 0) {
        throw new Error("API returned an invalid seller profile.");
      }
      return seller;
    },
  };
}
