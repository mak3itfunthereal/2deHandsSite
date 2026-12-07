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
