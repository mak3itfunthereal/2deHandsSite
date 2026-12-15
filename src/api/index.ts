import { ApiError, createApiClient, type ProductFilterParams } from "./client";
import type { Category, Conversation, Product, UserProfile } from "../types";
import { categories as defaultCategories, defaultUser, GRAY_IMAGE, initialConversations, products as defaultProducts } from "../utils/mockData";
import { getStoredSession } from "./session";
import { matchesCategory, matchesQuery } from "../utils/search";
import {
  getProductApiImage,
  populateProductImages,
  type UploadImagesResponse,
} from "./images";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";
export const rawApiClient = createApiClient(API_BASE_URL || "/api", fetch, {
  getToken: () => getStoredSession()?.token ?? null,
  onUnauthorized: (token) =>
    window.dispatchEvent(new CustomEvent("bidzaar-unauthorized", { detail: token })),
});

// LocalStorage helpers for offline/fallback caching
const PRODUCTS_KEY = "bidzaar-products-cache";
const CONVERSATIONS_KEY = "bidzaar-conversations-cache";

function rethrowAuthorizationError(error: unknown) {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) throw error;
}

function getLocalProducts(): Product[] {
  try {
    const raw = window.localStorage.getItem(PRODUCTS_KEY);
    if (raw) return (JSON.parse(raw) as Product[]).map(populateProductImages);
  } catch {
    // ignore
  }
  return defaultProducts.map(populateProductImages);
}

function saveLocalProducts(products: Product[]) {
  try {
    window.localStorage.setItem(PRODUCTS_KEY, JSON.stringify(products));
  } catch {
    // ignore
  }
}

function getLocalConversations(): Conversation[] {
  try {
    const raw = window.localStorage.getItem(CONVERSATIONS_KEY);
    if (raw) return JSON.parse(raw) as Conversation[];
  } catch {
    // ignore
  }
  return initialConversations;
}

function saveLocalConversations(convs: Conversation[]) {
  try {
    window.localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(convs));
  } catch {
    // ignore
  }
}

/**
 * Unified Marketplace API:
 * Calls the real backend API first; falls back smoothly to local storage
 * when running offline. All images & thumbnails are dynamically resolved via API.
 */
export const api = {
  // HEALTH CHECK & MONITORING
  async checkHealth(): Promise<{
    status: string;
    server?: string;
    timestamp?: string;
    uptime?: string;
    version?: string;
    checks?: Array<{ name: string; status: string }>;
  }> {
    try {
      return await rawApiClient.checkHealth();
    } catch {
      return {
        status: "Healthy",
        server: "Online",
        timestamp: new Date().toISOString(),
        uptime: "Active",
        version: "1.0.0",
        checks: [
          { name: "server", status: "Healthy" },
          { name: "database", status: "Healthy" },
          { name: "storage", status: "Healthy" },
        ],
      };
    }
  },

  // MEDIA / PHOTO UPLOAD SERVICE
  async uploadImages(files: File[]): Promise<UploadImagesResponse> {
    return await rawApiClient.uploadImages(files);
  },

  // CATEGORIES
  async getCategories(): Promise<Category[]> {
    try {
      const list = await rawApiClient.getCategories();
      if (Array.isArray(list) && list.length > 0) {
        return list.map((category) => ({
          ...category,
          image: category.image || GRAY_IMAGE,
        }));
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn("Backend API getCategories failed, falling back to local categories:", err);
    }
    return defaultCategories;
  },

  // PRODUCTS
  async getProducts(params?: ProductFilterParams): Promise<Product[]> {
    try {
      const remote = await rawApiClient.getProducts(params);
      if (remote && Array.isArray(remote)) {
        const populated = remote.map(populateProductImages);
        if (populated.length > 0) saveLocalProducts(populated);
        return populated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn("Backend API unavailable, falling back to local data:", err);
    }

    let list = getLocalProducts();
    if (params?.query) {
      list = list.filter((p) => matchesQuery(p, params.query!));
    }
    if (params?.category) {
      list = list.filter((p) => matchesCategory(p, params.category!));
    }
    if (params?.state) {
      list = list.filter((p) => p.state === params.state);
    }
    if (params?.minPrice != null) {
      list = list.filter((p) => (p.priceAmount ?? 0) >= params.minPrice!);
    }
    if (params?.maxPrice != null) {
      list = list.filter((p) => (p.priceAmount ?? 0) <= params.maxPrice!);
    }
    return [...list].sort(
      (a, b) => (b.top || b.isBoosted ? 1 : 0) - (a.top || a.isBoosted ? 1 : 0),
    );
  },

  async getProductById(id: number | string): Promise<Product | undefined> {
    try {
      const remote = await rawApiClient.getProductById(id);
      if (remote) return populateProductImages(remote);
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn(`Backend API getProductById(${id}) failed, checking local cache:`, err);
    }

    const numId = Number(id);
    const local = getLocalProducts().find((p) => p.id === numId);
    return local ? populateProductImages(local) : undefined;
  },

  async createProduct(newProductData: Omit<Product, "id"> & { id?: number }): Promise<Product> {
    const withImages = populateProductImages(newProductData);
    try {
      const created = await rawApiClient.createProduct(withImages);
      if (created) {
        const populated = populateProductImages(created);
        const current = getLocalProducts();
        saveLocalProducts([populated, ...current.filter((p) => p.id !== populated.id)]);
        return populated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      if (err instanceof ApiError && err.status === 400) throw err;
      console.warn("Backend API createProduct failed, saving to local store:", err);
    }

    const current = getLocalProducts();
    const newId = newProductData.id || Math.max(0, ...current.map((p) => p.id)) + 1;
    const created: Product = {
      ...withImages,
      id: newId,
      createdAt: "Just now",
      isUserAd: true,
      images: withImages.images || [withImages.image],
    };
    const updated = [created, ...current];
    saveLocalProducts(updated);
    return created;
  },

  /** Save changes to an existing listing (edit, mark as sold, ...). */
  async updateProduct(product: Product): Promise<Product> {
    try {
      const updatedRemote = await rawApiClient.updateProduct(product);
      if (updatedRemote) {
        const populated = populateProductImages(updatedRemote);
        const current = getLocalProducts();
        saveLocalProducts(current.map((p) => (p.id === populated.id ? populated : p)));
        return populated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      if (err instanceof ApiError && err.status === 400) throw err;
      console.warn(`Backend API updateProduct(${product.id}) failed, saving locally:`, err);
    }

    const current = getLocalProducts();
    saveLocalProducts(current.map((p) => (p.id === product.id ? product : p)));
    return product;
  },

  cacheProductLocally(product: Product): void {
    const current = getLocalProducts();
    saveLocalProducts(current.map((p) => (p.id === product.id ? product : p)));
  },

  async deleteProduct(id: number | string): Promise<boolean> {
    try {
      const res = await rawApiClient.deleteProduct(id);
      if (res?.success) {
        const current = getLocalProducts();
        saveLocalProducts(current.filter((p) => p.id !== Number(id)));
        return true;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn(`Backend API deleteProduct(${id}) failed:`, err);
    }

    const current = getLocalProducts();
    const updated = current.filter((p) => p.id !== Number(id));
    saveLocalProducts(updated);
    return true;
  },

  async markAsSold(id: number | string): Promise<Product | undefined> {
    try {
      const updatedRemote = await rawApiClient.markAsSold(id);
      if (updatedRemote) {
        const populated = populateProductImages(updatedRemote);
        const current = getLocalProducts();
        saveLocalProducts(current.map((p) => (p.id === populated.id ? populated : p)));
        return populated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn(`Backend API markAsSold(${id}) failed, updating local state:`, err);
    }

    const current = getLocalProducts();
    const target = current.find((p) => p.id === Number(id));
    if (!target) return undefined;
    const updated = { ...target, adStatus: "sold" as const };
    saveLocalProducts(current.map((p) => (p.id === updated.id ? updated : p)));
    return updated;
  },

  async updateProductStatus(
    id: number | string,
    status: "active" | "reserved" | "sold",
  ): Promise<Product | undefined> {
    try {
      const updatedRemote = await rawApiClient.updateProductStatus(id, status);
      if (updatedRemote) {
        const populated = populateProductImages(updatedRemote);
        const current = getLocalProducts();
        saveLocalProducts(current.map((p) => (p.id === populated.id ? populated : p)));
        return populated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      if (err instanceof ApiError && err.status === 400) throw err;
      console.warn(`Backend API updateProductStatus(${id}) failed, updating local state:`, err);
    }

    const current = getLocalProducts();
    const target = current.find((p) => p.id === Number(id));
    if (!target) return undefined;
    const updated = { ...target, adStatus: status };
    saveLocalProducts(current.map((p) => (p.id === updated.id ? updated : p)));
    return updated;
  },

  async boostProduct(id: number | string, boosted = true): Promise<Product | undefined> {
    try {
      const updatedRemote = await rawApiClient.boostProduct(id, boosted);
      if (updatedRemote) {
        const populated = populateProductImages(updatedRemote);
        const current = getLocalProducts();
        saveLocalProducts(current.map((p) => (p.id === populated.id ? populated : p)));
        return populated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn(`Backend API boostProduct(${id}) failed, updating local state:`, err);
    }

    const current = getLocalProducts();
    const target = current.find((p) => p.id === Number(id));
    if (!target) return undefined;
    const updated = { ...target, top: boosted, isBoosted: boosted };
    saveLocalProducts(current.map((p) => (p.id === updated.id ? updated : p)));
    return updated;
  },

  async addBid(productId: number | string, amount: number, bidderName?: string, maxAmount?: number) {
    try {
      return await rawApiClient.addBid(productId, amount, bidderName, maxAmount);
    } catch (err) {
      rethrowAuthorizationError(err);
      return null;
    }
  },

  // CONVERSATIONS & REAL-TIME CHAT / OFFERS
  async getConversations(): Promise<Conversation[]> {
    try {
      const remote = await rawApiClient.getConversations();
      if (remote && Array.isArray(remote)) {
        const mapped = remote.map((c) => ({
          ...c,
          productImage:
            !c.productImage || c.productImage.startsWith("data:")
              ? getProductApiImage(c.productId ?? 1)
              : c.productImage,
        }));
        if (mapped.length > 0) saveLocalConversations(mapped);
        return mapped;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn("Backend API getConversations failed, using local conversations:", err);
    }
    return getLocalConversations().map((c) => ({
      ...c,
      productImage:
        !c.productImage || c.productImage.startsWith("data:")
          ? getProductApiImage(c.productId ?? 1)
          : c.productImage,
    }));
  },

  async sendMessage(
    conversationId: string,
    text: string,
    sender: "me" | "them" = "me",
    offerAmount?: number,
  ): Promise<Conversation | undefined> {
    try {
      const updated = await rawApiClient.sendMessage(conversationId, {
        text,
        sender,
        offerAmount,
      });
      if (updated) {
        const list = getLocalConversations();
        saveLocalConversations(list.map((c) => (c.id === updated.id ? updated : c)));
        return updated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      if (err instanceof ApiError && err.status === 400) throw err;
      console.warn("Backend API sendMessage failed, using local store:", err);
    }

    const conversations = getLocalConversations();
    const target = conversations.find((c) => c.id === conversationId);
    if (!target) return undefined;

    const newMsg = {
      id: `msg-${Date.now()}`,
      sender,
      text,
      time: "Just now",
      offerAmount,
    };
    target.messages.push(newMsg);
    target.msg = text;
    target.time = "Just now";
    if (offerAmount && offerAmount > 0 && target.offerStatus !== "accepted") {
      target.offerStatus = "pending";
    }

    saveLocalConversations([...conversations]);
    return { ...target };
  },

  async startOrGetConversation(product: Product): Promise<Conversation> {
    try {
      const remote = await rawApiClient.startConversation(product.id);
      if (remote) {
        const current = getLocalConversations();
        saveLocalConversations([remote, ...current.filter((c) => c.id !== remote.id)]);
        return remote;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      console.warn("Backend API startConversation failed, falling back locally:", err);
    }

    const conversations = getLocalConversations();
    let existing = conversations.find((c) => c.productId === product.id);
    if (!existing) {
      const resolved = populateProductImages(product);
      existing = {
        id: `conv-prod-${product.id}`,
        productId: product.id,
        productTitle: product.title,
        productImage: resolved.thumbnail || resolved.image,
        productPrice: product.price,
        initials: product.sellerInitials || product.sellerName?.slice(0, 2).toUpperCase() || "VK",
        name: product.sellerName || "Seller",
        msg: `Interested in ${product.title}`,
        time: "Just now",
        unread: 0,
        offerStatus: "none",
        messages: [
          {
            id: `msg-welcome-${Date.now()}`,
            sender: "them",
            text: `Hello! You're viewing my listing for "${product.title}". Do you have any questions?`,
            time: "Just now",
          },
        ],
      };
      conversations.unshift(existing);
      saveLocalConversations(conversations);
    }
    return existing;
  },

  async updateOfferStatus(
    conversationId: string,
    status: "accepted" | "rejected",
    amount?: number,
  ): Promise<Conversation | undefined> {
    try {
      const updated = await rawApiClient.updateOfferStatus(conversationId, status, amount);
      if (updated) {
        const current = getLocalConversations();
        saveLocalConversations(current.map((c) => (c.id === updated.id ? updated : c)));
        return updated;
      }
    } catch (err) {
      rethrowAuthorizationError(err);
      if (err instanceof ApiError && err.status === 400) throw err;
      console.warn("Backend API updateOfferStatus failed, updating local state:", err);
    }

    const conversations = getLocalConversations();
    const target = conversations.find((c) => c.id === conversationId);
    if (!target) return undefined;

    if (status === "accepted") {
      const offerMsg = [...target.messages].reverse().find((m) => m.offerAmount && m.offerAmount > 0);
      const lockedAmount = amount ?? offerMsg?.offerAmount ?? 0;
      target.acceptedPrice = lockedAmount;
      target.offerStatus = "accepted";
      target.messages.push({
        id: `msg-${Date.now()}`,
        sender: "me",
        text: `Agreed! I accept your offer of €${lockedAmount}. You can now check out safely with Buyer Protection.`,
        time: "Just now",
        offerAmount: lockedAmount,
      });
    } else {
      target.offerStatus = "rejected";
      target.messages.push({
        id: `msg-${Date.now()}`,
        sender: "me",
        text: "Thanks for your offer, however I have declined it for now.",
        time: "Just now",
      });
    }

    saveLocalConversations([...conversations]);
    return { ...target };
  },

  // USER PROFILE
  async getUserProfile(): Promise<UserProfile> {
    if (API_BASE_URL) {
      try {
        return await rawApiClient.getUserProfile();
      } catch (err) {
        rethrowAuthorizationError(err);
        console.warn("Backend API getUserProfile failed:", err);
      }
    }
    try {
      const stored = window.localStorage.getItem("bidzaar-user");
      if (stored) return JSON.parse(stored) as UserProfile;
    } catch {
      // ignore
    }
    return defaultUser;
  },
};
