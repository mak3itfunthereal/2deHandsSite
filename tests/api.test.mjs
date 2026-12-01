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
