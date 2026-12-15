/**
 * Dynamic Image API Service
 * Loads, optimizes, and resolves product and category images dynamically via API,
 * including fast-loading server-generated WebP thumbnails.
 */

export const FALLBACK_IMAGE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='300' viewBox='0 0 400 300' fill='%23e2e8f0'%3E%3Crect width='400' height='300' fill='%23e2e8f0'/%3E%3C/svg%3E";

export interface ImageOptions {
  width?: number;
  height?: number;
  quality?: number;
  format?: "webp" | "auto";
}

export interface UploadedImageInfo {
  id: string;
  url: string;
  thumbnailUrl: string;
  originalSize: number;
  compressedSize: number;
  thumbnailSize: number;
  width: number;
  height: number;
  thumbnailWidth: number;
  thumbnailHeight: number;
  format: string;
}

export interface UploadImagesResponse {
  url: string;
  thumbnailUrl: string;
  images: UploadedImageInfo[];
}

/**
 * Curated high-resolution image IDs for second-hand categories
 */
const CATEGORY_IMAGE_IDS: Record<string, string> = {
  "1": "1485965120184-e220f721d03e", // Vintage City Bike
  "2": "1516035069371-29a1b244cc32", // Vintage Camera
  "3": "1580481077197-76b611e9f196", // Mid-century Chair
  "4": "1542291026-7eec264c27ff", // Retro Sneaker
  "5": "1532298229144-0ec0c57515c7", // Road Bike
  "6": "1511707171634-5f897ff02aa9", // Modern Smartphone
  "7": "1485955900006-10f4d324d411", // Monstera Plant
  "8": "1555041469-a586c61ea9bc", // Scandinavian Living Room
  bikes: "1485965120184-e220f721d03e",
  fietsen: "1485965120184-e220f721d03e",
  electronics: "1516035069371-29a1b244cc32",
  elektronica: "1516035069371-29a1b244cc32",
  furniture: "1580481077197-76b611e9f196",
  meubels: "1580481077197-76b611e9f196",
  clothing: "1523381210434-271e8be1f52b",
  kleding: "1523381210434-271e8be1f52b",
  books: "1544716278-ca5e3f4abd8c",
  boeken: "1544716278-ca5e3f4abd8c",
  sports: "1517649763962-0c623266ddc0",
  sport: "1517649763962-0c623266ddc0",
  garden: "1416879595882-3373a0480b5b",
  tuin: "1416879595882-3373a0480b5b",
  kids: "1515488042361-ee00e0ddd4e4",
  kinderen: "1515488042361-ee00e0ddd4e4",
};

/**
 * Derives a fast-loading thumbnail preview URL from a stored image URL.
 */
export function getThumbnailUrl(imageUrl: string): string {
  if (!imageUrl) return "";

  if (
    imageUrl.startsWith("/api/images/uploads/") &&
    imageUrl.endsWith(".webp") &&
    !imageUrl.endsWith("_thumb.webp")
  ) {
    return `${imageUrl.slice(0, -5)}_thumb.webp`;
  }

  if (imageUrl.includes("images.unsplash.com")) {
    return imageUrl.replace(/w=\d+/g, "w=400").replace(/h=\d+/g, "h=300");
  }

  return imageUrl;
}

/**
 * Dynamically resolves an optimized image URL via API for any product or category.
 */
export function getProductApiImage(
  item: { id?: number | string; category?: string; title?: string } | number | string,
  width = 600,
  height = 450,
): string {
  let id = 1;
  let key = "1";

  if (typeof item === "number") {
    id = item;
    key = String(((Math.abs(item) - 1) % 8) + 1);
  } else if (typeof item === "string") {
    const numeric = item.replace(/[^\d]/g, "");
    if (numeric) {
      key = numeric;
    } else {
      key = item.toLowerCase();
    }
  } else if (item && typeof item === "object") {
    id = Number(item.id) || 1;
    const catNum = item.category?.replace(/[^\d]/g, "");
    if (catNum) {
      key = catNum;
    } else if (item.category) {
      key = item.category.toLowerCase();
    } else {
      key = String(((Math.abs(id) - 1) % 8) + 1);
    }
  }

  const imageId =
    CATEGORY_IMAGE_IDS[key] ||
    CATEGORY_IMAGE_IDS[String(((Math.abs(id) - 1) % 8) + 1)] ||
    "1526738549149-8e07eca6c147";

  return `https://images.unsplash.com/photo-${imageId}?auto=format&fit=crop&w=${width}&h=${height}&q=80`;
}

/**
 * Returns gallery images for a product dynamically via the image API.
 */
export function getProductGalleryApiImages(
  productId: number | string,
  _category?: string,
  count = 3,
): string[] {
  const numId = Number(productId) || 1;
  const images: string[] = [];

  for (let i = 0; i < count; i++) {
    const offsetId = ((numId - 1 + i) % 8) + 1;
    images.push(getProductApiImage(offsetId, 800, 600));
  }

  return images;
}

/**
 * Dynamically fills all image and thumbnail fields of a product object via the API.
 * Preserves real server-uploaded WebP paths and user-uploaded photos.
 */
export function populateProductImages<
  T extends {
    id?: number;
    category?: string;
    image?: string;
    thumbnail?: string;
    images?: string[];
    thumbnails?: string[];
  },
>(product: T): T & { image: string; thumbnail: string; images: string[]; thumbnails: string[] } {
  const hasRealImage =
    Boolean(product.image) &&
    !product.image!.startsWith("data:") &&
    product.image !== FALLBACK_IMAGE &&
    !product.image!.includes("fill='%23e2e8f0'");

  const isUserDataUrl = Boolean(product.image?.startsWith("data:image/jpeg")) ||
    Boolean(product.image?.startsWith("data:image/png")) ||
    Boolean(product.image?.startsWith("data:image/webp"));

  const resolvedImage =
    hasRealImage || isUserDataUrl
      ? product.image!
      : getProductApiImage(product, 600, 450);

  const hasGallery =
    Boolean(product.images && product.images.length > 0) &&
    product.images!.every((img) => Boolean(img) && !img.includes("fill='%23e2e8f0'"));

  const resolvedGallery = hasGallery
    ? product.images!
    : hasRealImage || isUserDataUrl
      ? [resolvedImage]
      : getProductGalleryApiImages(product.id || 1, product.category, 3);

  const resolvedThumbnail = product.thumbnail || getThumbnailUrl(resolvedImage);
  const resolvedThumbnails =
    product.thumbnails && product.thumbnails.length === resolvedGallery.length
      ? product.thumbnails
      : resolvedGallery.map(getThumbnailUrl);

  return {
    ...product,
    image: resolvedImage,
    thumbnail: resolvedThumbnail,
    images: resolvedGallery,
    thumbnails: resolvedThumbnails,
  };
}

/**
 * Hero showcase image dynamically loaded via image API.
 */
export const HERO_IMAGE_API = getProductApiImage("1", 720, 540);
