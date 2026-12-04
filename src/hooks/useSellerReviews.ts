import { useCallback, useEffect, useState } from "react";
import { rawApiClient } from "../api";
import type { SellerReviews } from "../types";
import { createReviewApi } from "../utils/reviews";

export const reviewApi = createReviewApi(rawApiClient.request);

/** Loads a seller's reviews (average, count and list) from the backend. */
export function useSellerReviews(sellerId: number | null | undefined) {
  const [reviews, setReviews] = useState<SellerReviews | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (sellerId == null) {
      setReviews(null);
      return;
    }
    let active = true;
    reviewApi
      .getSellerReviews(sellerId)
      .then((result) => active && setReviews(result))
      .catch(() => active && setReviews(null));
    return () => {
      active = false;
    };
  }, [sellerId, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);
  return { reviews, reload };
}
