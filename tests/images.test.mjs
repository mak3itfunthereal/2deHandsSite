import test from "node:test";
import assert from "node:assert/strict";
import { createApiClient } from "../src/api/client.ts";
import { getThumbnailUrl, populateProductImages } from "../src/api/images.ts";

test("getThumbnailUrl derives _thumb.webp for uploaded server images", () => {
  const uploaded = "/api/images/uploads/a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4.webp";
  assert.equal(
    getThumbnailUrl(uploaded),
    "/api/images/uploads/a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4_thumb.webp",
  );
  assert.equal(
    getThumbnailUrl("/api/images/uploads/a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4_thumb.webp"),
    "/api/images/uploads/a1b2c3d4e5f6a1b2c3d4e5f6a1b2c3d4_thumb.webp",
  );
});

test("populateProductImages preserves uploaded image URLs and creates thumbnail previews", () => {
  const product = populateProductImages({
    id: 42,
    category: "Category 1",
    image: "/api/images/uploads/11112222333344445555666677778888.webp",
    images: [
      "/api/images/uploads/11112222333344445555666677778888.webp",
      "/api/images/uploads/9999aaaabbbbccccddddeeeeffff0000.webp",
    ],
  });

  assert.equal(product.image, "/api/images/uploads/11112222333344445555666677778888.webp");
  assert.equal(product.thumbnail, "/api/images/uploads/11112222333344445555666677778888_thumb.webp");
  assert.deepEqual(product.thumbnails, [
    "/api/images/uploads/11112222333344445555666677778888_thumb.webp",
    "/api/images/uploads/9999aaaabbbbccccddddeeeeffff0000_thumb.webp",
  ]);
});

test("createApiClient.uploadImages posts FormData without overriding multipart headers", async () => {
  let requestedUrl = "";
  let requestOptions;

  const client = createApiClient("http://localhost:5218/api", async (url, options) => {
    requestedUrl = String(url);
    requestOptions = options;
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          url: "/api/images/uploads/deadbeefdeadbeefdeadbeefdeadbeef.webp",
          thumbnailUrl: "/api/images/uploads/deadbeefdeadbeefdeadbeefdeadbeef_thumb.webp",
          images: [
            {
              id: "deadbeefdeadbeefdeadbeefdeadbeef",
              url: "/api/images/uploads/deadbeefdeadbeefdeadbeefdeadbeef.webp",
              thumbnailUrl: "/api/images/uploads/deadbeefdeadbeefdeadbeefdeadbeef_thumb.webp",
              originalSize: 2048,
              compressedSize: 512,
              thumbnailSize: 128,
              width: 800,
              height: 600,
              thumbnailWidth: 400,
              thumbnailHeight: 300,
              format: "webp",
            },
          ],
        }),
    };
  });

  const blob = new Blob(["fake-bytes"], { type: "image/png" });
  const file = new File([blob], "bike.png", { type: "image/png" });
  const result = await client.uploadImages([file]);

  assert.equal(requestedUrl, "http://localhost:5218/api/images/upload");
  assert.equal(requestOptions.method, "POST");
  assert.ok(requestOptions.body instanceof FormData);
  assert.equal(requestOptions.headers.get("Content-Type"), null);
  assert.equal(result.images[0].thumbnailUrl, "/api/images/uploads/deadbeefdeadbeefdeadbeefdeadbeef_thumb.webp");
});
