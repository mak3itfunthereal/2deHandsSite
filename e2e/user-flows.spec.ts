import zlib from "node:zlib";
import { test, expect, type Page } from "@playwright/test";

function createSamplePngBuffer(width = 32, height = 32): Buffer {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buf: Buffer) => {
    let c = -1;
    for (let i = 0; i < buf.length; i++) c = (c >>> 8) ^ crcTable[(c ^ buf[i]) & 0xff];
    return (c ^ -1) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const t = Buffer.from(type);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // 8-bit RGB
  const raw = Buffer.alloc(height * (1 + width * 3), 120);
  for (let y = 0; y < height; y++) raw[y * (1 + width * 3)] = 0;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

async function setupAuthStub(page: Page, preAuthenticate: boolean) {
  const futureExpiry = new Date(Date.now() + 3600_000).toISOString();
  await page.route("**/api/accounts/login", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        token: "playwright-test-jwt-token",
        expiresAt: futureExpiry,
      }),
    });
  });
  await page.route("**/api/accounts/me", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: 1,
        username: "TestUser",
        email: "testuser@example.com",
        isVerified: true,
        createdAt: "2026-01-01T00:00:00Z",
        role: "user",
      }),
    });
  });
  await page.route("**/api/user/profile", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        firstName: "TestUser",
        lastName: "",
        email: "testuser@example.com",
        city: "Utrecht",
      }),
    });
  });

  if (preAuthenticate) {
    await page.addInitScript(
      ({ expiresAt }) => {
        window.localStorage.setItem(
          "bidzaar-session",
          JSON.stringify({ token: "playwright-test-jwt-token", expiresAt }),
        );
      },
      { expiresAt: futureExpiry },
    );
  }
}

test.describe("Main User Flows", () => {
  test.beforeEach(async ({ context }) => {
    // Pre-set cookie consent to avoid modal blocking interaction
    await context.addCookies([
      {
        name: "bidzaar_cookie_consent",
        value: "necessary",
        domain: "localhost",
        path: "/",
      },
    ]);
  });

  test("1. Login flow: user can log in with valid credentials and access account", async ({ page }) => {
    await setupAuthStub(page, false);
    await page.goto("/#/login");
    await expect(page.locator(".app")).toBeVisible();
    await expect(page.locator("h1")).toContainText("Log in to Bidzaar");

    // Fill in credentials
    await page.fill('input[type="email"]', "testuser@example.com");
    await page.fill('input[type="password"]', "supersecret123");

    // Submit login form
    await page.click('button[type="submit"].primary');

    // Verify redirect to account page and profile rendered
    await expect(page).toHaveURL(/#\/account/);
    await expect(page.locator(".profile-summary h1")).toContainText("TestUser");
  });

  test("2. Ad post flow: user uploads photo (compressed + thumbnail) and publishes listing", async ({
    page,
  }) => {
    await setupAuthStub(page, true);
    await page.goto("/#/sell");
    await expect(page.locator(".app")).toBeVisible();
    await expect(page.locator("h1")).toContainText("Add photos");

    // Step 1: Upload real PNG photo to server -> compresses and generates thumbnail preview
    const pngBuffer = createSamplePngBuffer(32, 32);
    const fileInput = page.locator('input[type="file"]').first();
    await fileInput.setInputFiles({
      name: "gazelle-bike.png",
      mimeType: "image/png",
      buffer: pngBuffer,
    });

    const previewImg = page.locator(".photo-preview img").first();
    await expect(previewImg).toBeVisible();
    const previewSrc = await previewImg.getAttribute("src");
    expect(previewSrc).toMatch(/\/api\/images\/uploads\/[a-f0-9]+_thumb\.webp$/);

    await page.click('button.primary:has-text("Next step")');

    // Step 2: Title and category
    await expect(page.locator("h1")).toContainText("Title and category");
    const listingTitle = "Playwright Vintage Gazelle Fiets";
    await page.fill("#sell-title", listingTitle);
    await page.selectOption("#sell-category", "Category 1");
    await page.selectOption("#sell-condition", "Like new");
    await page.fill(
      "#sell-description",
      "Zeer nette Gazelle fiets, inclusief slot en werkende verlichting via de test runner.",
    );
    await page.click('button.primary:has-text("Next step")');

    // Step 3: Price -> fill asking price
    await expect(page.locator("h1")).toContainText("Price and offers");
    await page.fill("#sell-price", "185");
    await page.click('button.primary:has-text("Next step")');

    // Step 4: Pickup or shipping -> proceed
    await expect(page.locator("h1")).toContainText("Pickup or shipping");
    await page.click('button.primary:has-text("Next step")');

    // Step 5: Check and publish
    await expect(page.locator("h1")).toContainText("Check and publish");
    await expect(page.locator(".review-section-head h2").nth(1)).toContainText(listingTitle);
    await expect(page.locator(".review-section-head h2").nth(2)).toContainText("€ 185");

    await page.click('button.primary:has-text("Publish listing")');

    // Verify success notification and success screen
    await expect(page.locator(".action-notice")).toBeVisible();
    await expect(page.locator(".action-notice")).toContainText(
      "Your listing has been posted successfully!",
    );
    await expect(page.locator("h1")).toContainText("Your listing is live!");

    // Navigate to newly created product
    await page.click('button.primary:has-text("View your listing")');
    await expect(page).toHaveURL(/#\/product\/\d+/);
    await expect(page.locator(".detail-page h1")).toContainText(listingTitle);

    const detailImgSrc = await page.locator(".gallery-main img").getAttribute("src");
    expect(detailImgSrc).toMatch(/\/api\/images\/uploads\/[a-f0-9]+\.webp$/);

    // Clean up created listing + server image files so database stays clean
    const match = page.url().match(/#\/product\/(\d+)/);
    if (match) {
      await page.request.delete(`/api/products/${match[1]}?permanent=true`);
    }
  });

  test("3. Bidding flow: user can place an offer and view highest bid", async ({ page }) => {
    await setupAuthStub(page, true);

    const createRes = await page.request.post("/api/products", {
      data: {
        title: "Playwright Bidding Test Bike",
        priceAmount: 150,
        category: "Category 1",
        state: "Good",
      },
    });
    expect(createRes.ok()).toBeTruthy();
    const createdProduct = (await createRes.json()) as { id: number };

    try {
      await page.goto(`/#/product/${createdProduct.id}`);
      await expect(page.locator(".detail-page h1")).toContainText("Playwright Bidding Test Bike");

      // Click "Make an offer"
      const offerButton = page.locator('button:has-text("Make an offer")');
      await expect(offerButton).toBeVisible();
      await offerButton.click();

      // Verify offer modal appears
      const modal = page.locator(".modal");
      await expect(modal).toBeVisible();
      await expect(modal.locator(".eyebrow")).toContainText("Make an offer");

      // Set offer amount
      const offerInput = modal.locator('.offer-input input[type="number"]').first();
      await offerInput.fill("199");

      // Optional message
      await modal.locator("textarea").fill("Ik kan de fiets vanavond ophalen.");

      // Submit offer
      await modal.locator('button.primary:has-text("Send offer via chat")').click();

      // Modal closes and user is redirected to conversation
      await expect(modal).not.toBeVisible();
      await expect(page).toHaveURL(/#\/chat/);
      await expect(page.locator(".bubble.mine").last()).toContainText("I offer €199");

      // Return to product to verify bid is recorded in bids list
      await page.goto(`/#/product/${createdProduct.id}`);
      await expect(page.locator(".bids-card")).toContainText("€ 199");
      await expect(page.locator(".highest-bid-badge")).toContainText("€199");
    } finally {
      await page.request.delete(`/api/products/${createdProduct.id}?permanent=true`);
    }
  });

  test("4. Buy now flow: user can buy with Buyer Protection and complete purchase", async ({
    page,
  }) => {
    await setupAuthStub(page, true);
    await page.goto("/#/product/2");
    await expect(page.locator(".detail-page h1")).toBeVisible();

    // Ensure item starts as active if a prior manual run left it sold
    const soldBadge = page.locator('span:has-text("This item has been sold")');
    if (await soldBadge.isVisible().catch(() => false)) {
      await page.request.patch("/api/products/2/status", {
        data: { status: "active" },
      });
      await page.reload();
    }

    // Click "Buy now with Buyer Protection"
    const buyNowBtn = page.locator("button.buy-now");
    await expect(buyNowBtn).toBeVisible();
    await buyNowBtn.click();

    // Verify secure checkout modal opens
    const checkoutModal = page.locator(".checkout-modal");
    await expect(checkoutModal).toBeVisible();
    await expect(checkoutModal.locator("h2")).toContainText("Complete your order");

    // Verify Buyer Protection fee is included
    await expect(checkoutModal.locator(".checkout-breakdown")).toContainText(
      "Buyer Protection service",
    );
    await expect(checkoutModal.locator(".checkout-breakdown")).toContainText("€0.99");
    await expect(checkoutModal.locator(".checkout-row.total")).toBeVisible();

    // Click pay button to confirm order
    const payBtn = checkoutModal.locator("button.primary");
    await expect(payBtn).toBeVisible();
    await payBtn.click();

    // Verify order success confirmation
    await expect(checkoutModal.locator(".checkout-success-view")).toBeVisible();
    await expect(checkoutModal.locator("h2")).toContainText("Thank you for your purchase");
    await expect(checkoutModal).toContainText("BID-");

    // Verify system notice
    await expect(page.locator(".action-notice")).toBeVisible();
    await expect(page.locator(".action-notice")).toContainText(
      "Your purchase is protected by Buyer Protection",
    );

    // Close checkout and verify product is marked as sold
    await checkoutModal.locator('button.secondary:has-text("Go to home")').click();
    await page.goto("/#/product/2");
    await expect(page.locator('span:has-text("This item has been sold")')).toBeVisible();

    // Restore product 2 back to active so database & future runs stay clean
    await page.request.put("/api/products/2", {
      data: { id: 2, adStatus: "active" },
    });
  });
});
