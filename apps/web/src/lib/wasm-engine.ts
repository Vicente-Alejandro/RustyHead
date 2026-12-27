"use client";

import {
  type GameAction,
  type GameSnapshot,
  GameSnapshotSchema,
  type MatchConfig,
} from "@/types/game";

interface WasmEngineHandle {
  snapshot(maskOpponents: boolean): string;
  apply_action(actionJson: string): string;
  step_bot(): string;
  simulate_to_finish(): string;
  free(): void;
}

interface RustyHeadWasmModule {
  default: (
    init?: { module_or_path?: string | URL | Request } | string | URL | Request,
  ) => Promise<unknown>;
  WasmGameEngine: new (configJson: string) => WasmEngineHandle;
  engine_version: () => string;
}

let modulePromise: Promise<RustyHeadWasmModule> | null = null;

/** Cache-busting asset tag bumped whenever `rustyhead-wasm` ABI or rules change. */
const WASM_ASSET_VERSION = "0.2.0-strict";

/**
 * Loads the compiled `rustyhead-wasm` module directly from `/wasm/rustyhead_wasm.js`.
 *
 * Loading via runtime dynamic import keeps Next.js/Turbopack free of bundler WASM
 * shims and guarantees zero SSR execution.
 */
export async function loadRustyHeadWasm(): Promise<RustyHeadWasmModule> {
  if (typeof window === "undefined") {
    throw new Error("RustyHead WASM engine can only be initialized in the browser.");
  }

  if (!modulePromise) {
    modulePromise = (async () => {
      const wasmJsUrl = `${window.location.origin}/wasm/rustyhead_wasm.js?v=${WASM_ASSET_VERSION}`;
      const wasmBinUrl = `${window.location.origin}/wasm/rustyhead_wasm_bg.wasm?v=${WASM_ASSET_VERSION}`;

      // Use webpackIgnore to prevent static bundler resolution of public assets.
      const wasmModule = (await import(
        /* webpackIgnore: true */ wasmJsUrl
      )) as RustyHeadWasmModule;

      await wasmModule.default({ module_or_path: wasmBinUrl });
      return wasmModule;
    })().catch((err) => {
      modulePromise = null;
      throw err;
    });
  }

  return modulePromise;
}

/**
 * Typed client wrapper around a live `WasmGameEngine` instance.
 * Every snapshot crossing the WASM boundary is validated through `GameSnapshotSchema`.
 */
export class RustyHeadSession {
  private handle: WasmEngineHandle | null;

  private constructor(handle: WasmEngineHandle) {
    this.handle = handle;
  }

  static async create(config: MatchConfig): Promise<{
    session: RustyHeadSession;
    snapshot: GameSnapshot;
    version: string;
  }> {
    const wasm = await loadRustyHeadWasm();
    const handle = new wasm.WasmGameEngine(JSON.stringify(config));
    const session = new RustyHeadSession(handle);
    try {
      const snapshot = session.snapshot(true);
      if (config.rules.strict_mode && !snapshot.rules.strict_mode) {
        throw new Error(
          "Stale engine binary detected while starting Strict Mode. Please refresh the page.",
        );
      }
      return {
        session,
        snapshot,
        version: wasm.engine_version(),
      };
    } catch (err) {
      session.dispose();
      throw err;
    }
  }

  private requireHandle(): WasmEngineHandle {
    if (!this.handle) {
      throw new Error("RustyHeadSession has been disposed.");
    }
    return this.handle;
  }

  snapshot(maskOpponents = true): GameSnapshot {
    const raw = this.requireHandle().snapshot(maskOpponents);
    return GameSnapshotSchema.parse(JSON.parse(raw));
  }

  applyAction(action: GameAction): GameSnapshot {
    const raw = this.requireHandle().apply_action(JSON.stringify(action));
    return GameSnapshotSchema.parse(JSON.parse(raw));
  }

  stepBot(): GameSnapshot {
    const raw = this.requireHandle().step_bot();
    return GameSnapshotSchema.parse(JSON.parse(raw));
  }

  simulateToFinish(): GameSnapshot {
    const raw = this.requireHandle().simulate_to_finish();
    return GameSnapshotSchema.parse(JSON.parse(raw));
  }

  dispose(): void {
    if (this.handle) {
      this.handle.free();
      this.handle = null;
    }
  }
}
