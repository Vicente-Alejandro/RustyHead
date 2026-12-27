<div align="center">

# RustyHead

**Offline Chilean Carecaca table with a deterministic Rust WASM engine.**

[![Rust edition 2021](https://img.shields.io/badge/Rust-edition%202021-b7410e?style=flat-square&logo=rust&logoColor=white)](Cargo.toml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-24292f?style=flat-square&logo=nextdotjs&logoColor=white)](apps/web/package.json)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-235a97?style=flat-square&logo=typescript&logoColor=white)](apps/web/package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-0366d6?style=flat-square)](./LICENSE)

2–6&nbsp;players · Seeded&nbsp;Rust&nbsp;WASM · Strict&nbsp;Mode · 7-track&nbsp;Audio · EN&nbsp;/&nbsp;ES-CL

</div>

---

## Overview

RustyHead implements Chilean Carecaca (also known as Shithead or Palace) for 1 human player and 1 to 5 AI bots, running entirely in the browser with no runtime backend daemon. A Rust workspace (`rustyhead-core` and `rustyhead-wasm`) owns deck dealing, rule resolution, Strict Mode fault tracking, and five bot archetypes, while a Next.js App Router frontend renders linen-finished WebP cards, GPU spatial card choreography, a 7-track Club Jukebox, and local career progression.

> [!NOTE]
> RustyHead is in active `0.x` development. Snapshot JSON contracts and house-rule flags may change before `1.0`.

<img src="docs/screenshots/table-6p.png" alt="RustyHead six-player poker-club table showing five bot seats across the top felt arc, draw deck, discard pile, and burned stack in the center, and the player's face-up reserve beside the hand fan" width="838">

*(Six-player Classic Carecaca table running `rustyhead-wasm` in Chromium at 1440 px.)*

Included gameplay and tabletop features:

- **Three ruleset presets plus configurable decks:** Classic Carecaca (`2` reset, `7` lower-or-equal trap, `8` skip, `10` burn, `J` reverse, Joker pile dump), International Palace (`3` glass, no Jokers), and Chaos Sobremesa, with Auto/1/2 deck selection.
- **Competitive Strict Mode:** Strips all play aids and card dimming, allows illegal plays onto the discard pile, transfers liability to the latest offender, auto-audits illegal 0-card finishes, adds a zero-spoiler `Call Fault!` (`F`) stud with false-call penalties, awards `+25%` XP and Brass Chips, and shifts the table into back-room copper-gilt lighting.
- **Press-finished WebP deck and tactile table:** 54 playing-card faces finished on warm archival linen stock (`#F5F0E4`) from Byron Knoll's CC0 1.0 Public Domain artwork, 4 guilloche card backs, wool-baize and leather-rail textures, and unobstructed opponent blind-card counts.
- **7-track Club Jukebox and Web Audio foley:** Separate Lobby (3 tracks) and Match (4 tracks) `.ogg`/`.m4a` pools with lazy loading, a 2-buffer LRU PCM cache, 64-point equal-power crossfades, procedural tabletop foley, and an independent Music/Ambience/SFX mixer.
- **GPU spatial motion and local career ledger:** Compositor-only (`transform`/`opacity`) card flights using `ResizeObserver`-cached anchors with `prefers-reduced-motion` support, one-click post-escape Instant Finish or `4×` watch speed, 14 club badges, 3 session contracts, and 4 unlockable table felts in Zod-validated `localStorage`.

<img src="docs/screenshots/table-strict.png" alt="RustyHead Competitive Strict Mode table showing burnished copper bezel, silk-screened strict table inscription, unmasked hand cards, and machined Call Fault control on the armrest bar" width="838">

*(Competitive Strict Mode table at 1440 px with zero play hints and the `Call Fault!` control active.)*

See [Installation](#installation).

<details>
<summary>Table of Contents</summary>

- [Why RustyHead](#why-rustyhead)
- [Architecture](#architecture)
- [Requirements](#requirements)
- [Installation](#installation)
- [Scripts](#scripts)
- [Project Structure](#project-structure)
- [Contributing](#contributing)

</details>

---

## Why RustyHead

- **Deterministic Rust state machine compiled to WebAssembly.** `rustyhead-core` uses a self-contained `SplitMix64` PRNG and strict card-conservation invariants verified across 900 randomized bot-vs-bot fuzz matches (600 classic and 300 strict) in `cargo test`, keeping rule truth out of React components and reusable inside a future multiplayer server crate.
- **Bundler-free WASM loading with versioned cache safety.** `npm run build:wasm` runs `scripts/build-wasm.mjs` with `--remap-path-prefix` (stripping local host paths) and outputs static assets into `apps/web/public/wasm/`, served with `Cache-Control: public, max-age=0, must-revalidate`, loaded with `?v=0.2.0-strict`, and validated through `GameSnapshotSchema` on every transition.
- **Compositor-only motion and bounded audio memory.** Card sweeps, 3D blind-card flips, and interruptible WAAPI callouts run strictly on `transform` and `opacity` with zero per-turn layout reflows, while the dual-deck audio engine caps decoded PCM memory to 2 active buffers and tears down outgoing `AudioBufferSourceNode` instances after every crossfade.

### Non-Goals

- **No online multiplayer or user accounts in v1.x.** Matches currently run offline against local AI bots with browser-local progression; server-authoritative WebSocket multiplayer belongs to a separate server crate planned for a future online milestone.
- **No external runtime database or API daemon.** Running the web app requires only a static Next.js server or dev server with no background backend process.

---

## Architecture

```mermaid
flowchart LR
  Core[rustyhead-core] --> Wasm[rustyhead-wasm]
  Wasm --> Bridge[wasm-engine.ts + Zod]
  Bridge --> Table[GameTable + FlightLayer]
  Table --> Audio[Dual-Deck Web Audio]
  Table --> Store[useProfileStore]
```

---

## Requirements

| Requirement | Version |
|---|---|
| Node.js | 22+ |
| Rust toolchain (only to rebuild WASM) | 1.85+ with `wasm32-unknown-unknown` target |
| `wasm-bindgen-cli` (only to rebuild WASM) | 0.2.130 (matching `Cargo.lock`) |

---

## Installation

> [!NOTE]
> Running the web app writes player stats and preferences only to browser `localStorage` under `rustyhead.profile.v1` and `rustyhead.prefs.v1`. The compiled WASM module is checked into `apps/web/public/wasm/`, so Node.js alone is enough to run the app locally.

Clone the repository, install frontend dependencies, and start the Next.js dev server:

```bash
git clone https://github.com/Vicente-Alejandro/RustyHead.git
cd RustyHead/apps/web
npm ci
npm run dev
```

Open `http://localhost:3000` in your browser, choose **Normal** or **Strict** mode, and click **Deal Table** (or **Deal Strict**).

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
| `npm run build:wasm` | Compiles path-remapped `rustyhead-wasm` release binary into `public/wasm` |

---

## Project Structure

| Path | Role |
|---|---|
| `crates/rustyhead-core` | Pure deterministic Carecaca engine, Strict Mode fault rules, `SplitMix64` RNG, 5 bot archetypes, and 900-match fuzz suite |
| `crates/rustyhead-wasm` | `wasm-bindgen` JSON command and fog-of-war snapshot wrapper |
| `apps/web/src/app` | Next.js App Router routes (`/`, `/stats`, `/customize`, `/rules`) and table atmosphere styles |
| `apps/web/src/components` | `GameTable`, `TableFlightLayer`, `LobbyView`, `PlayingCard`, `OpponentSeat`, `MatchResultsModal`, and `AppHeader` |
| `apps/web/src/lib` | Versioned WASM loader, Zod progression engine, 7-track Web Audio jukebox, and EN/ES-CL dictionaries |
| `apps/web/public` | Prebuilt `wasm/` runtime assets, linen-finished WebP `cards/`, `textures/`, and `.ogg`/`.m4a` `audio/` stems |
| `scripts` | Offline asset and audio mastering pipelines (`build_assets.py`, `build_audio.py`) |
| `DESIGN.md` | Visual direction, WCAG contrast tokens, typography, and layout guardrails |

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

---

## License

[MIT](./LICENSE). Base playing-card face illustrations are adapted from Byron Knoll's CC0 1.0 Public Domain vector playing cards.
