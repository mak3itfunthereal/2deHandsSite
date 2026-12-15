import test from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "../src/api/client.ts";

test("createApiClient formats product queries correctly", async () => {
  let requestedUrl = "";

  const mockFetch = async (url) => {
    requestedUrl = String(url);
    return {
      ok: true,
      text: async () => JSON.stringify([{ id: 1, title: "Test Product" }]),
    };
  };

  const client = createApiClient("http://localhost:3000/api", mockFetch);
  const products = await client.getProducts({ query: "fiets", category: "Fietsen" });

  assert.equal(products.length, 1);
  assert.equal(products[0].title, "Test Product");
  assert.ok(requestedUrl.includes("q=fiets"));
  assert.ok(requestedUrl.includes("category=Fietsen"));
});

test("createApiClient handles createProduct POST request", async () => {
  let method = "";
  let body = "";

  const mockFetch = async (url, options) => {
    method = options.method;
    body = options.body;
    return {
      ok: true,
      text: async () => JSON.stringify({ id: 99, title: "Nieuwe Fiets" }),
    };
  };

  const client = createApiClient("http://localhost:3000/api", mockFetch);
  const created = await client.createProduct({ title: "Nieuwe Fiets", price: "€ 100" });

  assert.equal(method, "POST");
  assert.equal(created.id, 99);
  assert.ok(body.includes("Nieuwe Fiets"));
});

test("createApiClient creates an authenticated order for a listing", async () => {
  let requestedUrl = "";
  let requestOptions;
  const client = createApiClient("/api", async (url, options) => {
    requestedUrl = String(url);
    requestOptions = options;
    return {
      ok: true,
      text: async () => JSON.stringify({ id: 17, listingId: 99, status: "pending" }),
    };
  }, {
    getToken: () => "buyer-token",
    onUnauthorized: () => {},
  });

  const order = await client.createOrder(99);

  assert.equal(requestedUrl, "/api/orders");
  assert.equal(requestOptions.method, "POST");
  assert.equal(requestOptions.headers.get("Authorization"), "Bearer buyer-token");
  assert.deepEqual(JSON.parse(requestOptions.body), { listingId: 99 });
  assert.deepEqual(order, { id: 17, listingId: 99, status: "pending" });
});

test("createApiClient submits an authenticated listing report", async () => {
  let requestedUrl = "";
  let requestOptions;
  const client = createApiClient("/api", async (url, options) => {
    requestedUrl = String(url);
    requestOptions = options;
    return {
      ok: true,
      text: async () => JSON.stringify({
        id: 8,
        listingId: 24,
        reason: "scam",
        status: "pending",
        createdAt: "2026-12-08T09:00:00Z",
      }),
    };
  }, {
    getToken: () => "session-token",
    onUnauthorized: () => {},
  });

  const report = await client.createListingReport(24, "scam");

  assert.equal(requestedUrl, "/api/reports");
  assert.equal(requestOptions.method, "POST");
  assert.equal(requestOptions.headers.get("Authorization"), "Bearer session-token");
  assert.deepEqual(JSON.parse(requestOptions.body), { listingId: 24, reason: "scam" });
  assert.equal(report.status, "pending");
});

test("admin listing report requests use authenticated list and review endpoints", async () => {
  const requests = [];
  const client = createApiClient("/api", async (url, options) => {
    requests.push({ url: String(url), options });
    return {
      ok: true,
      text: async () => JSON.stringify(
        options.method === "GET"
          ? [{ id: 8, listingId: 24, reporterId: 9, reason: "offensive", status: "pending" }]
          : { status: "reviewed", notificationSent: false },
      ),
    };
  }, {
    getToken: () => "admin-session-token",
    onUnauthorized: () => {},
  });

  const reports = await client.getListingReports();
  const result = await client.markListingReportReviewed(8, "We reviewed your report.");

  assert.equal(requests[0].url, "/api/reports");
  assert.equal(requests[0].options.method, "GET");
  assert.equal(requests[0].options.headers.get("Authorization"), "Bearer admin-session-token");
  assert.equal(reports[0].id, 8);
  assert.equal(requests[1].url, "/api/reports/8/review");
  assert.equal(requests[1].options.method, "POST");
  assert.equal(requests[1].options.headers.get("Authorization"), "Bearer admin-session-token");
  assert.deepEqual(JSON.parse(requests[1].options.body), {
    reviewMessage: "We reviewed your report.",
  });
  assert.deepEqual(result, { status: "reviewed", notificationSent: false });
});

test("deleteCurrentAccount sends an authenticated DELETE request with the leaving reason", async () => {
  let requestedUrl = "";
  let requestOptions;
test("profile requests authenticate, send edits, and return the saved profile", async () => {
  const calls = [];
  const profile = { firstName: "Ada", lastName: "Lovelace", email: "ada@example.test", phone: "", city: "London", bio: "Hello" };
  const client = createApiClient("/api", async (url, options) => {
    calls.push({ url, options });
    return { ok: true, text: async () => JSON.stringify(profile) };
  }, { getToken: () => "token", onUnauthorized: () => {} });

  assert.deepEqual(await client.getUserProfile(), profile);
  assert.deepEqual(await client.updateUserProfile(profile), profile);
  assert.equal(calls[0].url, "/api/user/profile");
  assert.equal(calls[0].options.headers.get("Authorization"), "Bearer token");
  assert.equal(calls[1].options.method, "PUT");
  assert.deepEqual(JSON.parse(calls[1].options.body), profile);
});

test("profile errors are surfaced and invalid profile responses are rejected", async () => {
  const failing = createApiClient("/api", async () => ({ ok: false, status: 500, text: async () => "failed" }));
  await assert.rejects(failing.updateUserProfile({ firstName: "A", lastName: "", email: "a@example.test" }), /status 500/);
  const invalid = createApiClient("/api", async () => ({ ok: true, text: async () => "{}" }));
  await assert.rejects(invalid.getUserProfile(), /invalid profile/);
});

test("public seller profiles do not send credentials and validate responses", async () => {
  let authorization;
  const seller = { name: "Ada", isVerified: true, joinedAt: "2024-01-01T00:00:00Z", city: "London", bio: "", rating: null, reviewCount: 0 };
  const client = createApiClient("/api", async (url, options) => {
    assert.equal(url, "/api/sellers/42");
    authorization = options.headers.get("Authorization");
    return { ok: true, text: async () => JSON.stringify(seller) };
  }, { getToken: () => "token", onUnauthorized: () => {} });
  assert.deepEqual(await client.getSellerProfile(42), seller);
  assert.equal(authorization, null);
  await assert.rejects(client.getSellerProfile(-1), /Invalid seller ID/);
  seller.rating = 6;
  await assert.rejects(client.getSellerProfile(42), /invalid seller profile/);
});


test("createApiClient supports markAsSold, updateProductStatus, and softDeleteProduct endpoints", async () => {
  const calls = [];
  const client = createApiClient("http://localhost:3000/api", async (url, options) => {
    calls.push({ url: String(url), method: options.method, body: options.body });
    return {
      ok: true,
      text: async () => JSON.stringify({ id: 5, adStatus: "sold", success: true, softDeleted: true }),
    };
  });

  await client.markAsSold(5);
  await client.updateProductStatus(5, "reserved");
  await client.softDeleteProduct(5);

  assert.equal(calls[0].url, "http://localhost:3000/api/products/5/sold");
  assert.equal(calls[0].method, "PATCH");

  assert.equal(calls[1].url, "http://localhost:3000/api/products/5/status");
  assert.equal(calls[1].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[1].body), { status: "reserved" });

  assert.equal(calls[2].url, "http://localhost:3000/api/products/5/soft-delete");
  assert.equal(calls[2].method, "PATCH");
});

test("createApiClient supports boostProduct and priority sort query parameter", async () => {
  const calls = [];
  const client = createApiClient("http://localhost:3000/api", async (url, options) => {
    calls.push({ url: String(url), method: options.method, body: options.body });
    return {
      ok: true,
      text: async () => JSON.stringify({ id: 5, top: true, isBoosted: true }),
    };
  });

  await client.boostProduct(5, true);
  assert.equal(calls[0].url, "http://localhost:3000/api/products/5/boost");
  assert.equal(calls[0].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[0].body), { boosted: true });

  await client.getProducts({ query: "bike", sort: "price_asc" });
  assert.ok(calls[1].url.includes("q=bike"));
  assert.ok(calls[1].url.includes("sort=price_asc"));
});

test("createApiClient supports conversation messages and offer status update endpoints", async () => {
  const calls = [];
  const client = createApiClient("http://localhost:3000/api", async (url, options) => {
    calls.push({ url: String(url), method: options.method, body: options.body });
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          id: "1",
          acceptedPrice: 140,
          offerStatus: "accepted",
          messages: [{ id: "10", sender: "me", text: "I offer €140", time: "Just now", offerAmount: 140 }],
        }),
    };
  });

  await client.startConversation(1, "Is this still available?");
  await client.sendMessage("1", { text: "I offer €140", sender: "me", offerAmount: 140 });
  await client.updateOfferStatus("1", "accepted", 140);

  assert.equal(calls[0].url, "http://localhost:3000/api/conversations");
  assert.equal(calls[0].method, "POST");
  assert.equal(JSON.parse(calls[0].body).listingId, 1);

  assert.equal(calls[1].url, "http://localhost:3000/api/conversations/1/messages");
  assert.equal(calls[1].method, "POST");
  assert.equal(JSON.parse(calls[1].body).offerAmount, 140);

  assert.equal(calls[2].url, "http://localhost:3000/api/conversations/1/offer");
  assert.equal(calls[2].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[2].body), { status: "accepted", amount: 140 });
});

test("createApiClient supports auto-bid maxAmount when placing bids", async () => {
  let body = "";
  const client = createApiClient("http://localhost:3000/api", async (_url, options) => {
    body = options.body;
    return {
      ok: true,
      text: async () =>
        JSON.stringify({ id: "1", amount: 150, autoBidTriggered: true, leadingBidAmount: 151 }),
    };
  });

  const result = await client.addBid(5, 150, "Buyer", 220);
  assert.deepEqual(JSON.parse(body), { amount: 150, bidderName: "Buyer", maxAmount: 220 });
  assert.equal(result.autoBidTriggered, true);
  assert.equal(result.leadingBidAmount, 151);
});

test("identity document uploads use multipart form data and the stored bearer token", async () => {
  let requestedUrl = "";
  let requestOptions;
  const client = createApiClient("/api", async (url, options) => {
    requestedUrl = String(url);
    requestOptions = options;
    return { ok: true, text: async () => JSON.stringify({ status: "pending" }) };
  }, {
    getToken: () => "session-token",
    onUnauthorized: () => {},
  });
  const testImage = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], {
    type: "image/png",
  });

  const result = await client.uploadIdentityDocument(testImage);

  assert.equal(requestedUrl, "/api/accounts/me/identity-document");
  assert.equal(requestOptions.method, "POST");
  assert.equal(requestOptions.headers.get("Authorization"), "Bearer session-token");
  assert.equal(requestOptions.headers.get("Content-Type"), null);
  assert.ok(requestOptions.body instanceof FormData);
  assert.equal(requestOptions.body.get("file").type, "image/png");
  assert.deepEqual(result, { status: "pending" });
});
