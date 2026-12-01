import type { Review, SellerReviews } from "../types";

type ApiRequest = <T>(path: string, options?: RequestInit) => Promise<T>;

export function createReviewApi(request: ApiRequest) {
  return {
    getSellerReviews: (sellerId: number) =>
      request<SellerReviews>(`reviews/sellers/${sellerId}`, { method: "GET" }),

    submitReview: (orderId: number, rating: number, comment: string) =>
      request<Review>("reviews", {
        method: "POST",
        body: JSON.stringify({ orderId, rating, comment }),
      }),
  };
}

export function getReviewSummary(reviews: SellerReviews | null | undefined) {
  return { average: reviews?.average ?? 0, count: reviews?.count ?? 0 };
}

export function reviewErrorMessage(error: unknown) {
  const responseBody = (error as { responseBody?: unknown } | null)?.responseBody;
  if (typeof responseBody === "string") {
    try {
      const body = JSON.parse(responseBody) as { message?: unknown; errors?: Record<string, unknown> };
      if (typeof body.message === "string") return body.message;
      if (body.errors) return "Choose 1 to 5 stars and keep the review short.";
    } catch {
      // Fall through to the generic message.
    }
  }
  if ((error as { status?: unknown } | null)?.status === 401) return "Log in to review the seller.";
  return "The review could not be saved. Please try again.";
}
