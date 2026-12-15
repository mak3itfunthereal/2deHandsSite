import test from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "../src/api/client.ts";
import { createReviewApi, getReviewSummary, reviewErrorMessage } from "../src/utils/reviews.ts";

test("review api uses the seller and create endpoints with the bearer token", async () => {
  const calls = [];
  const client = createApiClient("/api", async (url, options) => {
    calls.push({ url, options });
    const body = options.method === "GET"
      ? { sellerId: 9, average: 4.5, count: 2, reviews: [] }
      : { id: 1, orderId: 3, sellerId: 9, rating: 5, comment: "Top", reviewerName: "buyer", createdAt: "2026-12-01T12:00:00Z" };
    return { ok: true, text: async () => JSON.stringify(body) };
  }, { getToken: () => "stored-token", onUnauthorized: () => {} });
  const reviews = createReviewApi(client.request);

  const summary = await reviews.getSellerReviews(9);
  const created = await reviews.submitReview(3, 5, "Top");

  assert.equal(calls[0].url, "/api/reviews/sellers/9");
  assert.equal(calls[1].url, "/api/reviews");
  assert.equal(calls[1].options.method, "POST");
  assert.deepEqual(JSON.parse(calls[1].options.body), { orderId: 3, rating: 5, comment: "Top" });
  assert.equal(calls[1].options.headers.get("Authorization"), "Bearer stored-token");
  assert.deepEqual(getReviewSummary(summary), { average: 4.5, count: 2 });
  assert.equal(created.sellerId, 9);
});

test("review summary and error messages handle missing data", () => {
  assert.deepEqual(getReviewSummary(null), { average: 0, count: 0 });
  assert.equal(
    reviewErrorMessage({ status: 409, responseBody: JSON.stringify({ message: "You have already reviewed this order." }) }),
    "You have already reviewed this order.",
  );
  assert.equal(reviewErrorMessage({ status: 401, responseBody: "" }), "Log in to review the seller.");
});
