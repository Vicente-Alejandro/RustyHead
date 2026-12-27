<div align="center">

# RustyHead

**Chilean Carecaca table with a shared Rust WASM and WebSocket engine.**

[![Rust edition 2021](https://img.shields.io/badge/Rust-edition%202021-b7410e?style=flat-square&logo=rust&logoColor=white)](Cargo.toml)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-24292f?style=flat-square&logo=nextdotjs&logoColor=white)](apps/web/package.json)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-235a97?style=flat-square&logo=typescript&logoColor=white)](apps/web/package.json)
[![License: MIT](https://img.shields.io/badge/License-MIT-0366d6?style=flat-square)](./LICENSE)

2–6&nbsp;players · Solo&nbsp;WASM&nbsp;+&nbsp;Online&nbsp;WS · Strict&nbsp;Mode · 7-track&nbsp;Audio · EN&nbsp;/&nbsp;ES-CL

</div>

---

## Overview

RustyHead implements Chilean Carecaca (also known as Shithead or Palace) for 2 to 6 players, playable offline against local AI bots via WebAssembly or online in real-time rooms over WebSockets. A single deterministic Rust engine (`rustyhead-core`) owns dealing, rule resolution, Strict Mode fault tracking, and five bot archetypes across both `rustyhead-wasm` (browser solo) and `rustyhead-server` (authoritative Axum + Tokio rooms), paired with a Next.js App Router frontend featuring linen-finished WebP cards, GPU spatial card flights, a 7-track Club Jukebox, and local career progression.

> [!NOTE]
> RustyHead is in active `0.x` development. Snapshot JSON contracts, WebSocket frame schemas, and house-rule flags may change before `1.0`.

<img src="docs/screenshots/table-6p.png" alt="RustyHead six-player poker-club table showing five opponent seats across the top felt arc, draw deck, discard pile, and burned stack in the center, and the player's face-up reserve beside the hand fan" width="838">

*(Six-player Classic Carecaca table running in Chromium at 1440 px.)*

Included gameplay and tabletop features:

- **Solo WASM and Authoritative Online Tables:** Play instantly offline against 1 to 5 bots, or open the **Online Table** tab to host private/public rooms (2–6 seats, optional bot fill), share `/?room=CODE` invite links, reclaim seats across page reloads via `sessionStorage` tokens, and vote on rematches.
- **Three ruleset presets plus configurable decks:** Classic Carecaca (`2` reset, `7` lower-or-equal trap, `8` skip, `10` burn, `J` reverse, Joker pile dump), International Palace (`3` glass, no Jokers), and Chaos Sobremesa, with Auto/1/2 deck selection.
- **Competitive Strict Mode:** Strips all play aids and card dimming, allows illegal plays onto the discard pile, transfers liability to the latest offender, auto-audits illegal 0-card finishes, adds a zero-spoiler `Call Fault!` (`F`) stud with false-call penalties, awards `+25%` XP and Brass Chips, and shifts the table into back-room copper-gilt lighting.
- **Press-finished WebP deck and tactile table:** 54 playing-card faces finished on warm archival linen stock (`#F5F0E4`) from Byron Knoll's CC0 1.0 Public Domain artwork, 4 guilloche card backs, wool-baize and leather-rail textures, and unobstructed opponent blind-card counts.
- **7-track Club Jukebox and Web Audio foley:** Separate Lobby (3 tracks) and Match (4 tracks) `.ogg`/`.m4a` pools with lazy loading, a 2-buffer LRU PCM cache, 64-point equal-power crossfades, procedural tabletop foley, and an independent Music/Ambience/SFX mixer.
- **GPU spatial motion and local career ledger:** Compositor-only (`transform`/`opacity`) card flights using `ResizeObserver`-cached anchors with `prefers-reduced-motion` support, 14 club badges, 3 session contracts, and 4 unlockable table felts in Zod-validated `localStorage`.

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

- **Single deterministic Rust rules engine across WASM and WebSockets.** `rustyhead-core` drives both browser solo play (`rustyhead-wasm`) and online multiplayer rooms (`rustyhead-server`), using a self-contained `SplitMix64` PRNG and strict card-conservation invariants verified across 900 randomized fuzz matches (600 classic and 300 strict) in `cargo test`.
- **Server-enforced fog-of-war and race-safe Strict Mode.** Online rooms call `GameState::snapshot_for` per recipient to strip opponent hands, mask the match `seed` to `0`, and scrub hidden fault counters until `Finished`; each room actor binds seat identity via immutable `conn_id`, checks `expected_seq` to prevent late `Call Fault!` false-alarm penalties, and recovers disconnects with 256-bit `seat_token`s and automatic bot takeover after 15 seconds.
- **Bundler-free WASM loading with versioned cache safety.** `npm run build:wasm` runs `scripts/build-wasm.mjs` with `--remap-path-prefix` (stripping local host paths) and outputs static assets into `apps/web/public/wasm/`, served with `Cache-Control: public, max-age=0, must-revalidate`, loaded with `?v=0.2.0-strict`, and validated through `GameSnapshotSchema` on every transition.
- **Compositor-only motion and bounded audio memory.** Card sweeps, 3D blind-card flips, and interruptible WAAPI callouts run strictly on `transform` and `opacity` with zero per-turn layout reflows, while the dual-deck audio engine caps decoded PCM memory to 2 active buffers and tears down outgoing `AudioBufferSourceNode` instances after every crossfade.

### Non-Goals

- **No user accounts, passwords, or external database.** Online tables are ephemeral in-memory rooms joined by nickname and 6-character code; career XP, chips, badges, and felt unlocks stay local to browser `localStorage`.
- **No mandatory backend for solo play.** Offline matches against 1 to 5 AI bots execute entirely in `rustyhead-wasm` in the browser whenever no WebSocket server is configured or reachable.

---

## Architecture

```mermaid
flowchart LR
  Core[rustyhead-core] --> Wasm[rustyhead-wasm]
  Core --> Server[rustyhead-server Axum WS]
  Wasm --> Client[Next.js Web Client]
  Server --> Client
  Client --> Audio[Dual-Deck Web Audio]
  Client --> Store[useProfileStore]
```

---

## Requirements

| Requirement | Version |
|---|---|
| Node.js | 22+ |
| Rust toolchain (online server or WASM rebuild) | 1.85+ (`wasm32-unknown-unknown` target for WASM) |
| `wasm-bindgen-cli` (only to rebuild WASM) | 0.2.130 (matching `Cargo.lock`) |

---

## Installation

> [!NOTE]
> Running the web app writes player stats and preferences only to browser `localStorage` (`rustyhead.profile.v1`, `rustyhead.prefs.v1`) and active online reconnect tokens to `sessionStorage` (`rustyhead.online.session.v1`). Because the compiled WASM module is checked into `apps/web/public/wasm/`, Node.js alone is enough to play offline solo locally.

Clone the repository, install frontend dependencies, and start the Next.js dev server:

```bash
git clone https://github.com/Vicente-Alejandro/RustyHead.git
cd RustyHead/apps/web
npm ci
npm run dev
```

Open `http://localhost:3000` in your browser, choose **Normal** or **Strict** mode, and click **Deal Table** (or **Deal Strict**).

### Running the online multiplayer server

To enable **Online Table** rooms locally, start `rustyhead-server` from the repository root in a second terminal:

```bash
cargo run -p rustyhead-server
```

The server listens on `http://0.0.0.0:8080` (`GET /healthz`, `GET /api/rooms`, and `GET /ws`). When the frontend is served from `localhost` or `127.0.0.1` without `NEXT_PUBLIC_MULTIPLAYER_WS_URL`, it connects automatically to `ws://<host>:8080/ws`.

### Deployment and environment variables

Deploy `apps/web` to any Node.js or Next.js host (such as Vercel) and run `crates/rustyhead-server` via its multi-stage non-root Docker image (for example on Fly.io or Railway):

```bash
docker build -f crates/rustyhead-server/Dockerfile -t rustyhead-server .
```

| Variable | Target | Default |
|---|---|---|
| `NEXT_PUBLIC_MULTIPLAYER_WS_URL` | `apps/web` | Auto `ws://localhost:8080/ws` locally; Solo-only if unset in prod |
| `PORT` | `rustyhead-server` | `8080` |
| `ALLOWED_ORIGINS` | `rustyhead-server` | Empty (permits dev origins; set comma-separated prod URLs) |
| `MAX_ROOMS` | `rustyhead-server` | `500` (clamped `1..=5000`) |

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
| `npm run test:e2e` | Runs Playwright Chromium E2E tests (solo and 2-browser online) |
| `npm run build:wasm` | Compiles path-remapped `rustyhead-wasm` release binary into `public/wasm` |

---

## Project Structure

| Path | Role |
|---|---|
| `crates/rustyhead-core` | Pure deterministic Carecaca engine, Strict Mode fault rules, per-viewer fog-of-war snapshots, `SplitMix64` RNG, and 900-match fuzz suite |
| `crates/rustyhead-wasm` | `wasm-bindgen` JSON command and snapshot wrapper for offline browser solo play |
| `crates/rustyhead-server` | Authoritative Axum 0.8 + Tokio WebSocket room server, token-bucket rate limiter, `Dockerfile`, and real-socket integration tests |
| `apps/web/src/app` | Next.js App Router routes (`/`, `/stats`, `/customize`, `/rules`) and table atmosphere styles |
| `apps/web/src/components` | `GameTable`, `TableFlightLayer`, `LobbyView`, `OnlineRoomView`, `PlayingCard`, `OpponentSeat`, `MatchResultsModal`, and `AppHeader` |
| `apps/web/src/lib` | Versioned WASM loader, Zod-validated `OnlineRoomClient`, progression engine, 7-track Web Audio jukebox, and EN/ES-CL dictionaries |
| `apps/web/public` | Prebuilt `wasm/` runtime assets, linen-finished WebP `cards/`, `textures/`, and `.ogg`/`.m4a` `audio/` stems |
| `scripts` | Offline asset and audio mastering pipelines (`build_assets.py`, `build_audio.py`) |
| `DESIGN.md` | Visual direction, WCAG contrast tokens, typography, and layout guardrails |

---

## Contributing

Verify the full Rust workspace and Next.js frontend before opening a pull request:

```bash
cargo fmt --all -- --check
cargo test --workspace
cargo clippy -p rustyhead-core -p rustyhead-server --all-targets -- -D warnings
cargo clippy -p rustyhead-wasm --target wasm32-unknown-unknown -- -D warnings
```

From `apps/web`, run `npm run typecheck`, `npm run lint`, `npm run test`, and `npm run build` (see [Scripts](#scripts)).

---

## License

[MIT](./LICENSE). Base playing-card face illustrations are adapted from Byron Knoll's CC0 1.0 Public Domain vector playing cards.
