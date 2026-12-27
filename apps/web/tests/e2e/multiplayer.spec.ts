import { expect, test } from "@playwright/test";
import { type ChildProcess, spawn } from "child_process";
import fs from "fs";
import path from "path";

const SCREENSHOT_DIR =
  process.env.RUSTYHEAD_SCREENSHOT_DIR ??
  path.resolve(process.cwd(), "test-results/visual_v5");

const SERVER_HEALTH_URL = "http://127.0.0.1:8080/healthz";
const SERVER_ROOMS_URL = "http://127.0.0.1:8080/api/rooms";

interface CapturedSnapshotFrame {
  type: "game_snapshot";
  rev: number;
  snapshot: {
    seed: number;
    phase: string;
    human_player_id: number | null;
    pile_constraint: { pile_count: number; burned_count: number };
    stats: { total_turns: number; human_bluffs_passed: number };
    players: Array<{ id: number; name: string; hand: unknown[] }>;
  };
}

let serverProc: ChildProcess | null = null;

async function isServerHealthy(): Promise<boolean> {
  try {
    const res = await fetch(SERVER_HEALTH_URL);
    return res.ok;
  } catch {
    return false;
  }
}

async function waitForServer(timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isServerHealthy()) return;
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error(`rustyhead-server did not become healthy at ${SERVER_HEALTH_URL}`);
}

test.beforeAll(async () => {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  if (await isServerHealthy()) return;

  const repoRoot = path.resolve(process.cwd(), "../..");
  const binName = process.platform === "win32" ? "rustyhead-server.exe" : "rustyhead-server";
  const debugBin = path.join(repoRoot, "target", "debug", binName);
  const releaseBin = path.join(repoRoot, "target", "release", binName);
  const binPath = fs.existsSync(debugBin) ? debugBin : releaseBin;

  if (!fs.existsSync(binPath)) {
    throw new Error(
      `Missing rustyhead-server binary at ${debugBin} or ${releaseBin}. Run 'cargo build -p rustyhead-server' first.`,
    );
  }

  serverProc = spawn(binPath, [], {
    cwd: repoRoot,
    env: {
      ...process.env,
      PORT: "8080",
      ALLOWED_ORIGINS:
        "http://127.0.0.1:3100,http://localhost:3100,http://127.0.0.1:3000,http://localhost:3000",
    },
    stdio: "ignore",
  });

  await waitForServer();
});

test.afterAll(() => {
  if (serverProc && !serverProc.killed) {
    serverProc.kill();
    serverProc = null;
  }
});

test("runs real 2-browser online Strict match with invite deep-link, fog-of-war anti-cheat, live sync, and reload reconnect", async ({
  browser,
}) => {
  const hostContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const guestContext = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });

  const hostPage = await hostContext.newPage();
  const guestPage = await guestContext.newPage();

  const hostErrors: string[] = [];
  const guestErrors: string[] = [];
  const hostFailed: string[] = [];
  const guestFailed: string[] = [];
  const hostSnapshots: CapturedSnapshotFrame[] = [];
  const guestSnapshots: CapturedSnapshotFrame[] = [];

  const wireMonitor = (
    page: typeof hostPage,
    errors: string[],
    failed: string[],
    snapshots: CapturedSnapshotFrame[],
  ) => {
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("response", (res) => {
      if (res.status() >= 400) failed.push(`${res.status()} ${res.url()}`);
    });
    page.on("websocket", (ws) => {
      ws.on("framereceived", (ev) => {
        if (typeof ev.payload !== "string") return;
        try {
          const parsed = JSON.parse(ev.payload) as { type?: string };
          if (parsed.type === "game_snapshot") {
            snapshots.push(parsed as CapturedSnapshotFrame);
          }
        } catch {
          // Ignore non-JSON frames
        }
      });
    });
  };

  wireMonitor(hostPage, hostErrors, hostFailed, hostSnapshots);
  wireMonitor(guestPage, guestErrors, guestFailed, guestSnapshots);

  try {
    // 1. Host opens Lobby -> Online Table -> Host Private Table
    await hostPage.goto("/");
    await hostPage.getByRole("tab", { name: "Online Table" }).click();
    await hostPage.locator("#online-nickname-input").fill("HostAlice");
    await hostPage.getByRole("button", { name: "Host Private Table" }).click();

    const codeLocator = hostPage.getByTestId("room-code-value");
    await expect(codeLocator).toBeVisible({ timeout: 10_000 });
    const roomCode = (await codeLocator.textContent())?.trim() ?? "";
    expect(roomCode).toMatch(/^[A-Z2-9]{6}$/);

    // Configure 2P + Strict + Public
    await hostPage.getByRole("button", { name: "2P" }).click();
    await hostPage.getByRole("button", { name: "Strict" }).click();
    await hostPage.getByRole("button", { name: "Private" }).click();
    await expect(hostPage.getByRole("button", { name: "Public" })).toBeVisible();

    // Verify public directory REST endpoint reflects the live table
    await expect
      .poll(async () => {
        const res = await fetch(SERVER_ROOMS_URL);
        if (!res.ok) return false;
        const body = (await res.json()) as { rooms?: Array<{ code: string }> };
        return Boolean(body.rooms?.some((r) => r.code === roomCode));
      })
      .toBe(true);

    // 2. Guest joins via ?room=CODE invite deep-link
    await guestPage.goto(`/?room=${roomCode}`);
    await expect(guestPage.locator("#online-join-code")).toHaveValue(roomCode, {
      timeout: 10_000,
    });
    await guestPage.locator("#online-nickname-input").fill("GuestBob");
    await guestPage.getByRole("button", { name: "Join" }).click();

    await expect(guestPage.getByText("Public Table Lobby")).toBeVisible({
      timeout: 10_000,
    });
    await guestPage.getByRole("button", { name: "Mark Ready" }).click();
    await expect(guestPage.getByRole("button", { name: "Not Ready" })).toBeVisible();

    // Host sees GuestBob ready & Deal Strict enabled
    await expect(hostPage.getByText("GuestBob")).toBeVisible({ timeout: 10_000 });
    const dealBtn = hostPage.getByRole("button", { name: /Deal Strict/ });
    await expect(dealBtn).toBeEnabled();

    await hostPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "09-online-room-waiting-1440x900.png"),
    });

    // 3. Deal Strict Match -> Simultaneous Pre-Match Swap
    await dealBtn.click();
    await expect(hostPage.getByText("Pre-Match Swap")).toBeVisible({ timeout: 15_000 });
    await expect(guestPage.getByText("Pre-Match Swap")).toBeVisible({ timeout: 15_000 });
    await expect(hostPage.locator('.poker-room-floor[data-strict="true"]')).toBeVisible();
    await expect(guestPage.locator('.poker-room-floor[data-strict="true"]')).toBeVisible();

    // Host locks setup first -> sees waiting state until Guest locks too
    await hostPage.getByRole("button", { name: /Lock & Deal/ }).click();
    await expect(
      hostPage.getByText("Waiting for other players to lock setup..."),
    ).toBeVisible({ timeout: 5_000 });

    await guestPage.getByRole("button", { name: /Lock & Deal/ }).click();
    await expect(hostPage.getByText("Pre-Match Swap")).toBeHidden({ timeout: 10_000 });
    await expect(guestPage.getByText("Pre-Match Swap")).toBeHidden({ timeout: 10_000 });

    // Both players see real cards decoded and Strict Call Fault stud
    await expect(hostPage.getByRole("button", { name: /Call Fault!/i })).toBeVisible();
    await expect(guestPage.getByRole("button", { name: /Call Fault!/i })).toBeVisible();

    await hostPage.waitForFunction(() => {
      const imgs = Array.from(document.querySelectorAll<HTMLImageElement>('img[src*="/cards/"]'));
      return imgs.length >= 6 && imgs.every((img) => img.complete && img.naturalWidth > 0);
    });
    await hostPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "10-online-table-strict-host-1440x900.png"),
    });

    // 4. Active player plays 1 card -> verify real-time sync on BOTH clients
    const hostHasTurn = await hostPage.getByText("Your Turn").isVisible();
    const activePage = hostHasTurn ? hostPage : guestPage;
    await expect(activePage.getByText("Your Turn")).toBeVisible();

    const playableCards = activePage.locator('button[data-playable="true"]');
    await expect(playableCards).toHaveCount(3);
    // Prefer a non-10, non-Joker card so pile_count increments visibly (fallback to first)
    const count = await playableCards.count();
    let pickIdx = 0;
    for (let i = 0; i < count; i++) {
      const label = (await playableCards.nth(i).getAttribute("aria-label")) ?? "";
      if (!/10|Joker/i.test(label)) {
        pickIdx = i;
        break;
      }
    }
    await playableCards.nth(pickIdx).click();
    await activePage.getByRole("button", { name: /^Play$|^Slam/ }).click();

    await expect
      .poll(() => hostSnapshots[hostSnapshots.length - 1]?.snapshot.stats.total_turns ?? 0, {
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(1);
    await expect
      .poll(() => guestSnapshots[guestSnapshots.length - 1]?.snapshot.stats.total_turns ?? 0, {
        timeout: 10_000,
      })
      .toBeGreaterThanOrEqual(1);

    const latestHost = hostSnapshots[hostSnapshots.length - 1]!;
    const latestGuest = guestSnapshots[guestSnapshots.length - 1]!;
    expect(latestHost.rev).toBe(latestGuest.rev);
    expect(latestHost.snapshot.pile_constraint.pile_count).toBe(
      latestGuest.snapshot.pile_constraint.pile_count,
    );

    // 5. Real-Wire Anti-Cheat Audit across EVERY received game_snapshot frame on BOTH clients
    expect(hostSnapshots.length).toBeGreaterThanOrEqual(2);
    expect(guestSnapshots.length).toBeGreaterThanOrEqual(2);

    for (const [label, frames] of [
      ["host", hostSnapshots],
      ["guest", guestSnapshots],
    ] as const) {
      for (const frame of frames) {
        if (frame.snapshot.phase === "finished") continue;
        expect(frame.snapshot.seed, `${label} rev=${frame.rev} seed leak`).toBe(0);
        expect(
          frame.snapshot.stats.human_bluffs_passed,
          `${label} rev=${frame.rev} bluff oracle leak`,
        ).toBe(0);
        for (const p of frame.snapshot.players) {
          if (p.id !== frame.snapshot.human_player_id) {
            expect(
              p.hand.length,
              `${label} rev=${frame.rev} leaked opponent seat ${p.id} hand`,
            ).toBe(0);
          }
        }
      }
    }

    // 6. Reload reconnect via sessionStorage seat token
    await guestPage.reload();
    await expect(guestPage.getByRole("button", { name: "Leave Table" })).toBeVisible({
      timeout: 10_000,
    });
    await expect(guestPage.getByRole("button", { name: /Call Fault!/i })).toBeVisible();
    await expect(guestPage.getByText("STRICT", { exact: true })).toBeVisible();

    // 7. Mobile 390x844 horizontal overflow check on live online table
    await guestPage.setViewportSize({ width: 390, height: 844 });
    await guestPage.waitForTimeout(250);
    const hasHorizontalOverflow = await guestPage.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 2,
    );
    expect(hasHorizontalOverflow).toBe(false);
    await guestPage.screenshot({
      path: path.join(SCREENSHOT_DIR, "11-online-table-mobile-390x844.png"),
      fullPage: true,
    });

    expect(hostFailed).toEqual([]);
    expect(guestFailed).toEqual([]);
    expect(hostErrors).toEqual([]);
    expect(guestErrors).toEqual([]);
  } finally {
    await hostContext.close();
    await guestContext.close();
  }
});
