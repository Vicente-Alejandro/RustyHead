# RustyHead Design System

## Visual World: Cantina Brass & Baize

RustyHead rejects generic neon-purple dark-mode templates in favor of a tactile South American card-club tabletop: warm baize felt, brushed antique brass hardware, dark roasted walnut rails, and thick ivory linen playing cards with crisp ink engraving.

## Surface Mode

- **Primary surface (`/`)**: **Experience / Operate** — The card table leads immediately. Every active rule (`≤ 7`, `Glass → Beat Q`, `3/4 to Burn`, legal vs dimmed cards) is diegetically stamped onto the table so a first-time visitor understands Turn 1 without reading a manual.
- **Secondary surfaces (`/stats`, `/customize`, `/rules`)**: **Operate / Read** — High-contrast editorial layout using tabular numerals, clear hierarchy, and zero decorative clutter.

## Color Tokens

- **Table Felts (user-selectable)**:
  - `emerald_club` (default): radial `#173c2e` → `#0c2018`, walnut rail `#1a130e`, brass inlay `#d4a857`
  - `mahogany_saloon`: radial `#3c191a` → `#1b0b0c`, dark oak rail `#160e0b`, burnished copper `#d98245`
  - `valparaiso_slate`: radial `#172c3a` → `#0c1720`, smoked cedar rail `#12151a`, weathered gold `#d8b164`
  - `terracotta_cantina`: radial `#462618` → `#1e100a`, espresso rail `#140d09`, warm amber `#e4a84e`
- **Playing Card Stock**:
  - Card face stock: `#f7f2e7` (warm archival linen, never harsh `#ffffff`)
  - Card border: `#d6cbb6` (default), `#c9963b` (selected brass lift), `#b91c1c` (red suit ink), `#18181b` (black suit ink)
  - Power card micro-badges (high-contrast ≥ 4.5:1):
    - `2 RESET`: Deep teal `#0f766e` text `#f0fdfa`
    - `3 GLASS`: Steel slate `#334155` text `#f8fafc`
    - `7 ≤ 7`: Amber rust `#9a3412` text `#fff7ed`
    - `8 SKIP`: Royal indigo `#3730a3` text `#eef2ff`
    - `10 BURN`: Molten ember `#b91c1c` text `#fef2f2`
    - `J REV`: Forest bronze `#166534` text `#f0fdf4`
    - `JOKER DUMP`: Obsidian & gold `#18181b` text `#fbbf24`
- **UI Chrome**:
  - Rail background: `#120e0b` / `#1b1511`
  - Hairline brass dividers: `rgba(212, 168, 87, 0.24)`
  - Primary text on dark: `#f4efe4` (contrast > 13:1)
  - Muted warm text on dark: `#c6b89e` (contrast > 7:1 — tinted warm, never cold gray)
  - Primary CTA (Rust Copper / Brass): `#c2571a` hover `#d46424` with `#fffbf4` label

## Typography

- **Display / Card Indices**: `Fraunces` (optical editorial serif loaded via `next/font/google`)
- **UI / Controls / Body**: `Plus Jakarta Sans` (clean humanist sans)
- **Tabular Stats / Counters / Seeds**: `JetBrains Mono` (`font-variant-numeric: tabular-nums`)

## Motion & Juice Philosophy

- Exponential `ease-out` (`cubic-bezier(0.23, 1, 0.32, 1)`) on entrances and card lifts; zero `ease-in` on UI controls.
- Hover lifts strictly gated with `@media (hover: hover) and (pointer: fine)`.
- Full `prefers-reduced-motion: reduce` support: removes shake and travel while retaining crisp opacity/border state clarity.
- One authored celebration layer: 10-Burn and 4-of-a-Kind trigger an ember burst and subtle 180ms table micro-recoil; Joker Dump pulses a warm warning ripple toward the victim seat.

## Layout Guardrails

- Support 2 to 6 seated players seamlessly across `1440×900`, `768×1024`, and `390×844` without horizontal scroll or clipped controls.
- Opponents render as compact arc seats (avatar emblem + name + active zone pill + hand badge + 3 mini face-up cards + 3 blind pips) — never fanned hands.
- Human player always owns the bottom ergonomic dock: 3 face-down slots layered beneath 3 face-up slots, plus an interactive fanned hand with instant multi-select for matching ranks.
- Zero kickers/eyebrows above headings, zero gradient text, zero emoji standing in for icons (Lucide + custom SVG only), zero one-sided colored border bars.
