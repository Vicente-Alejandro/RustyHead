import { expect, test } from "@playwright/test";
import fs from "fs";
import path from "path";

const SCREENSHOT_DIR =
  process.env.RUSTYHEAD_SCREENSHOT_DIR ??
  path.resolve(process.cwd(), "test-results/visual_v4");

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test("renders poker-club Lobby, real CC0 WebP cards, clean 6P table with zero dashed ring or helper badges, and fast tab navigation", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const failedRequests: string[] = [];

  page.on("pageerror", (err) => consoleErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.status() >= 400) {
      failedRequests.push(`${res.status()} ${res.url()}`);
    }
  });

  // 1. Desktop 1440x900 Poker-Club Lobby (zero Rust/WASM UI strings!)
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "RustyHead" })).toBeVisible();
  await expect(page.getByText("Classic Carecaca")).toBeVisible();
  await expect(page.getByText(/Rust WASM|Motor Rust/i)).toHaveCount(0);

  // Verify every rendered card <img> decoded cleanly (naturalWidth > 0)
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img[src*="/cards/"]'));
    return imgs.length >= 5 && imgs.every((img) => img.complete && img.naturalWidth > 0);
  });

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "01-lobby-v4-1440x900.png"),
  });

  // 2. Configure 6P + 2 Decks + Turbo inside Table Options drawer
  await page.getByRole("button", { name: "6P" }).click();
  await page.getByRole("button", { name: "2", exact: true }).click();
  await page.getByRole("button", { name: /Table Options/ }).click();
  await page.getByRole("button", { name: "Turbo" }).click();
  await page.getByRole("button", { name: /Deal Table · 6P/ }).click();

  // Verify Swap Phase renders cleanly with real WebP cards and ZERO dashed SVG orbit ring
  await expect(page.getByText("Pre-Match Swap")).toBeVisible({ timeout: 15_000 });
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img[src*="/cards/"]'));
    return imgs.length >= 15 && imgs.every((img) => img.complete && img.naturalWidth > 0);
  });
  await expect(page.locator('svg circle[stroke-dasharray]')).toHaveCount(0);

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "02-table-6p-swap-v4-1440x900.png"),
  });

  // Lock Reserve & start Turn 1
  await page.getByRole("button", { name: /Lock & Deal/ }).click();
  await expect(page.getByText("Pre-Match Swap")).toBeHidden();

  // Wait until Your Turn
  await expect(page.getByText("Your Turn")).toBeVisible({ timeout: 15_000 });
  // Verify opponent blind-card counters (3 Blind) are rendered visibly
  await expect(page.getByLabel("3 Blind").first()).toBeVisible();

  // Verify Quick Rules modal has NO helper-label toggle
  await page.getByRole("button", { name: /Open rules/i }).click();
  await expect(page.getByText("Table Rules")).toBeVisible();
  await expect(page.getByText(/Show helper labels/i)).toHaveCount(0);
  await page.getByRole("button", { name: "Close" }).click();

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "03-table-6p-playing-v4-1440x900.png"),
  });

  // Play one legal card or take pile
  const playableBtn = page.locator('button[data-playable="true"]').first();
  if ((await playableBtn.count()) > 0) {
    await playableBtn.click();
    const playCta = page.getByRole("button", { name: /^Play$|^Slam/ });
    if (await playCta.isEnabled()) {
      await playCta.click();
    }
  } else {
    const takeBtn = page.getByRole("button", { name: /Take \(/ });
    if (await takeBtn.isVisible()) {
      await takeBtn.click();
    }
  }

  // Mobile 390x844 overflow check
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "04-table-6p-mobile-v4-390x844.png"),
    fullPage: true,
  });

  // Verify instant client-side tab switching across all routes + Workshop real-card preview & 7-track Jukebox
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("link", { name: "Workshop" }).click();
  await expect(page.getByRole("heading", { name: "Table Workshop" })).toBeVisible();
  await expect(page.getByText(/Club Jukebox \(7 tracks\)/i)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cueca de Cantina" })).toBeVisible();
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img[src*="/cards/"]'));
    return imgs.length >= 6 && imgs.every((img) => img.complete && img.naturalWidth > 0);
  });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "05-customize-v4-1440x900.png"),
    fullPage: true,
  });

  await page.getByRole("link", { name: "Rules" }).click();
  await expect(page.getByRole("heading", { name: /Field Guide/i })).toBeVisible();
  await page.waitForFunction(() => {
    const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img[src*="/cards/"]'));
    return imgs.length >= 7 && imgs.every((img) => img.complete && img.naturalWidth > 0);
  });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "06-rules-v4-1440x900.png"),
    fullPage: true,
  });

  await page.getByRole("link", { name: "Career" }).click();
  await expect(page.getByRole("heading", { name: /Career & Ledger/i })).toBeVisible();

  expect(failedRequests).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

test("supports Competitive Strict Mode with zero table aids, playable illegal cards, versioned WASM, and diegetic Strict atmosphere", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const wasmUrls: string[] = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("response", (res) => {
    if (res.url().includes("/wasm/")) {
      wasmUrls.push(res.url());
    }
  });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");

  // Enable Strict Mode in the Dealer's Rail
  await page.getByRole("button", { name: "Strict" }).click();
  await expect(page.getByText("+25% XP · Chips")).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "07-lobby-strict-1440x900.png"),
  });

  // Switch to Turbo for snappy E2E turn progression and deal Strict table
  await page.getByRole("button", { name: /Table Options/ }).click();
  await page.getByRole("button", { name: "Turbo" }).click();
  await page.getByRole("button", { name: /Deal Strict · 3P/ }).click();

  await expect(page.getByText("STRICT", { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('.poker-room-floor[data-strict="true"]')).toBeVisible();
  await expect(page.getByText("STRICT TABLE · CALL FAULT")).toBeVisible();
  // Call Fault stud stays hidden during Pre-Match Swap
  await expect(page.getByRole("button", { name: /Call Fault!/i })).toHaveCount(0);

  await page.getByRole("button", { name: /Lock & Deal/ }).click();

  // Wait for Your Turn in Strict Mode
  await expect(page.getByText("Your Turn")).toBeVisible({ timeout: 20_000 });

  // Zero constraint hint spoilers: pure Pile count only, Call Fault stud present, all 3 hand cards playable
  await expect(page.getByRole("button", { name: /Call Fault!/i })).toBeVisible();
  await expect(page.getByText(/No legal play/i)).toHaveCount(0);
  await expect(page.locator('button[data-playable="true"]')).toHaveCount(3);
  expect(wasmUrls.some((u) => u.includes("rustyhead_wasm_bg.wasm?v=0.2.0-strict"))).toBe(true);

  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "08-table-strict-1440x900.png"),
  });

  // Play the first hand card (legal or illegal — engine MUST accept it in Strict Mode!)
  await page.locator('button[data-playable="true"]').first().click();
  await page.getByRole("button", { name: /^Play$|^Slam/ }).click();

  expect(consoleErrors).toEqual([]);
});
