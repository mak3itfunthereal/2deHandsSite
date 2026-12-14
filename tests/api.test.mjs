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

  const client = createApiClient("http://localhost:3000/api", async (url, options) => {
    requestedUrl = String(url);
    requestOptions = options;
    return { ok: true, text: async () => "" };
  }, {
    getToken: () => "session-token",
    onUnauthorized: () => {},
  });

  await client.deleteCurrentAccount("Privacy reasons");

  assert.equal(requestedUrl, "http://localhost:3000/api/accounts/me");
  assert.equal(requestOptions.method, "DELETE");
  assert.equal(requestOptions.headers.get("Authorization"), "Bearer session-token");
  assert.deepEqual(JSON.parse(requestOptions.body), { reason: "Privacy reasons" });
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
