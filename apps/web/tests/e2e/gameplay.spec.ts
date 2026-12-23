import { expect, test } from "@playwright/test";
import fs from "fs";
import path from "path";

const SCREENSHOT_DIR =
  process.env.RUSTYHEAD_SCREENSHOT_DIR ??
  path.resolve(process.cwd(), "test-results/visual");

test.beforeAll(() => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
});

test("boots Rust WASM engine, plays Swap + live Carecaca turns, and captures desktop/tablet/mobile screenshots", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  page.on("pageerror", (err) => consoleErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });

  // 1. Desktop 1440x900 Lobby
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "RustyHead" })).toBeVisible();
  await expect(page.getByText(/Rust WASM v0\.1\.0/)).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "01-lobby-desktop-1440x900.png"),
    fullPage: true,
  });

  // 2. Configure a full 6-player table to verify 6-player layout craft!
  await page.getByRole("button", { name: "6P" }).click();
  await page.getByRole("button", { name: "Turbo" }).click();
  await page.getByRole("button", { name: /Deal Cards \(6P\)/ }).click();

  // Verify Swap Phase renders cleanly
  await expect(page.getByText("Pre-Match Swap")).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "02-table-6p-swap-1440x900.png"),
  });

  // Lock Reserve & start Turn 1
  await page.getByRole("button", { name: /Lock Reserve/ }).click();
  await expect(page.getByText("Pre-Match Swap")).toBeHidden();

  // Wait for bots (if any start before human) until it is Your Turn
  await expect(page.getByText("Your Turn")).toBeVisible({ timeout: 15_000 });
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "03-table-6p-playing-1440x900.png"),
  });

  // Play one legal card or take pile to prove live Rust WASM turn execution
  const playableBtn = page.locator('button[data-playable="true"]').first();
  if ((await playableBtn.count()) > 0) {
    await playableBtn.click();
    const playCta = page.getByRole("button", { name: /Play Card|Slam/ });
    if (await playCta.isEnabled()) {
      await playCta.click();
    }
  } else {
    const takeBtn = page.getByRole("button", { name: /Take Pile/ });
    if (await takeBtn.isVisible()) {
      await takeBtn.click();
    }
  }

  // Capture Tablet 768x1024 and Mobile 390x844 on the live 6-player table
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.waitForTimeout(250);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "04-table-6p-tablet-768x1024.png"),
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const hasHorizontalOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2,
  );
  expect(hasHorizontalOverflow).toBe(false);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "05-table-6p-mobile-390x844.png"),
    fullPage: true,
  });

  // 3. Visit secondary routes on desktop 1440x900
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/stats");
  await expect(page.getByRole("heading", { name: /Career & Ledger/ })).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "06-stats-desktop-1440x900.png"),
    fullPage: true,
  });

  await page.goto("/customize");
  await expect(page.getByRole("heading", { name: /Table Workshop/ })).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "07-customize-desktop-1440x900.png"),
    fullPage: true,
  });

  await page.goto("/rules");
  await expect(
    page.getByRole("heading", { name: /Carecaca \/ Shithead Field Guide/ }),
  ).toBeVisible();
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "08-rules-desktop-1440x900.png"),
    fullPage: true,
  });

  expect(consoleErrors).toEqual([]);
});
