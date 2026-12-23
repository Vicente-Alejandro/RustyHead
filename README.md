<div align="center">

# RustyHead

**Offline Chilean Carecaca card table with a deterministic Rust WebAssembly engine.**

[![Rust edition 2021](https://img.shields.io/badge/Rust-edition%202021-b7410e?style=flat-square&logo=rust&logoColor=white)](Cargo.toml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-24292f?style=flat-square&logo=nextdotjs&logoColor=white)](apps/web/package.json)
[![React 19](https://img.shields.io/badge/React-19-0366d6?style=flat-square&logo=react&logoColor=white)](apps/web/package.json)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-235a97?style=flat-square&logo=typescript&logoColor=white)](apps/web/package.json)

2–6&nbsp;seated&nbsp;players · Seeded&nbsp;Rust&nbsp;WASM · Procedural&nbsp;Web&nbsp;Audio · EN&nbsp;/&nbsp;ES-CL

</div>

---

## Overview

RustyHead implements Chilean Carecaca (also known as Shithead or Palace) for 1 human player and 1 to 5 AI bots, running entirely in the browser with no backend daemon. A Rust workspace (`rustyhead-core` and `rustyhead-wasm`) owns deck dealing, rule resolution, and five bot archetypes, while a Next.js App Router frontend renders custom SVG cards, procedural Web Audio foley, and local career progression.

> [!NOTE]
> RustyHead is in active `0.x` development. Snapshot JSON contracts and house-rule flags may change before `1.0`.

<img src="docs/screenshots/table-6p.png" alt="RustyHead six-player table showing five compact bot seats across the top arc, draw deck and discard pile with active rule badge in the center, and the player's locked face-up reserve beside the interactive hand dock" width="838">

*(Six-player Chilean Carecaca table running `rustyhead-wasm` in Chromium at 1440 px.)*

Included gameplay and progression features:

- **Three ruleset presets plus custom toggles:** Chilean Carecaca (`2` reset, `7` lower-or-equal trap, `8` skip, `10` burn, `J` reverse, Joker pile dump), International Palace (adds transparent `3` glass, disables Jokers), and Chaos Sobremesa.
- **Automatic multi-deck scaling:** 1 deck (52–54 cards) for 2 to 4 players; 2 decks (104–108 cards) enforced for 5 to 6 players so every seat receives 9 cards with a populated draw pile.
- **Diegetic Turn-1 clarity:** Special cards print their active power badges directly on the card face, illegal cards step back into muted linen stock, and the discard pile stamps the active rank or `≤ 7` constraint live.
- **Zero-wait post-escape flow:** Escaping early unlocks a one-click Instant Finish action that resolves remaining bot turns in Rust/WASM, or a 4x watch speed toggle.
- **Local career ledger and workshop:** Tracks XP, rank titles, Brass Chips, escape streaks, 12 club badges, 3 session contracts, and unlockable table felts and engraved SVG card backs in Zod-validated `localStorage`.

See [Installation](#installation).

---

## Why RustyHead

- **Deterministic Rust state machine compiled to WebAssembly.** `rustyhead-core` uses a self-contained `SplitMix64` PRNG and strict card-conservation invariants verified across 600 randomized bot-vs-bot fuzz matches in `cargo test`, keeping rule truth out of React components and ready to drop into a future multiplayer server crate.
- **Bundler-free WASM loading with Zod boundary validation.** `wasm-bindgen --target web` outputs static assets into `apps/web/public/wasm/`, loaded only inside a client-only module and parsed through `GameSnapshotSchema` on every transition so `next build` produces static routes with zero webpack WASM shims.
- **Zero-asset procedural audio and vector cards.** All 54 card faces, 4 card backs, and 15 tabletop sound cues (linen slides, pitch-scaled combo slams, burn whooshes, Joker stings) are generated from inline SVG and the Web Audio API with no external binary media dependencies.

### Non-Goals

- **No online multiplayer or user accounts in v1.** Matches run offline against local AI bots with browser-local progression; server-authoritative WebSocket rooms belong to a separate server crate.
- **No external runtime database or API daemon.** Running the web app requires only a static Next.js server or dev server with no background backend process.

---

## Architecture

```mermaid
flowchart LR
  Core[rustyhead-core] --> Wasm[rustyhead-wasm]
  Wasm --> Bridge[wasm-engine.ts + Zod]
  Bridge --> Table[GameTable.tsx]
  Table --> Audio[Web Audio Foley]
  Table --> Store[useProfileStore]
```

---

## Requirements

| Requirement | Version |
|---|---|
| Node.js | 22+ |
| Rust toolchain (only to rebuild WASM) | 1.85+ with `wasm32-unknown-unknown` target |
| `wasm-bindgen-cli` (only to rebuild WASM) | 0.2.130 (matching `Cargo.toml`) |

---

## Installation

> [!NOTE]
> Running the web app writes player stats and preferences only to browser `localStorage` under `rustyhead.profile.v1` and `rustyhead.prefs.v1`. The compiled WASM module is already checked into `apps/web/public/wasm/`, so Node.js alone is enough to run the app locally.

Clone the repository, install frontend dependencies, and start the Next.js dev server:

```bash
git clone https://github.com/Vicente-Alejandro/RustyHead.git
cd RustyHead/apps/web
npm ci
npm run dev
```

Open `http://localhost:3000` in your browser and select **Deal Quick 3-Player Table** or configure a 2 to 6 player match.

### Rebuilding the Rust WebAssembly engine

If you edit code inside `crates/rustyhead-core` or `crates/rustyhead-wasm`, regenerate the static WASM bundle from `apps/web`:

```bash
npm run build:wasm
```

---

## Scripts

Run from `apps/web`:

| Script | Action |
|---|---|
| `npm run dev` | Starts Next.js development server with Turbopack |
| `npm run build` | Builds optimized static production routes |
| `npm run start` | Serves the production build locally |
| `npm run typecheck` | Runs strict TypeScript checking (`tsc --noEmit`) |
| `npm run lint` | Runs ESLint across `apps/web` |
| `npm run test` | Executes Vitest unit and component tests |
| `npm run test:e2e` | Runs Playwright Chromium E2E tests against production build |
| `npm run build:wasm` | Compiles `rustyhead-wasm` release binary and updates `public/wasm` |

---

## Project Structure

| Path | Role |
|---|---|
| `crates/rustyhead-core` | Pure deterministic Carecaca engine, house rules, `SplitMix64` RNG, 5 bot archetypes, and 600-match fuzz tests |
| `crates/rustyhead-wasm` | `wasm-bindgen` JSON command and fog-of-war snapshot wrapper |
| `apps/web/src/app` | Next.js App Router routes (`/`, `/stats`, `/customize`, `/rules`) and global design tokens |
| `apps/web/src/components` | `GameTable`, `LobbyView`, `PlayingCard`, `OpponentSeat`, `MatchResultsModal`, and `AppHeader` |
| `apps/web/src/lib` | WASM session loader, Zod progression math, procedural Web Audio synthesizer, and EN/ES-CL dictionaries |
| `apps/web/public/wasm` | Prebuilt `rustyhead_wasm.js` and `rustyhead_wasm_bg.wasm` static runtime assets |
| `DESIGN.md` | Visual world, WCAG contrast tokens, typography, and layout guardrails |

---

## Contributing

Verify both the Rust workspace and Next.js frontend before opening a pull request:

```bash
cargo fmt --all -- --check
cargo test --workspace
cargo clippy -p rustyhead-core --all-targets -- -D warnings
cargo clippy -p rustyhead-wasm --target wasm32-unknown-unknown -- -D warnings
```

From `apps/web`, run `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` (see [Scripts](#scripts)).
