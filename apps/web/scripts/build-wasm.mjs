import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(scriptDir, "..");
const repoRoot = path.resolve(webDir, "..", "..");
const homeDir = os.homedir();
const cargoHome = process.env.CARGO_HOME || path.join(homeDir, ".cargo");
const rustupHome = process.env.RUSTUP_HOME || path.join(homeDir, ".rustup");

const remapArgs = [
  `--remap-path-prefix=${repoRoot}=/workspace`,
  `--remap-path-prefix=${cargoHome}=/cargo`,
  `--remap-path-prefix=${rustupHome}=/rustup`,
  `--remap-path-prefix=${homeDir}=/home`,
];

const existingFlags = (process.env.RUSTFLAGS || "").trim();
const mergedRustflags = [existingFlags, ...remapArgs].filter(Boolean).join(" ");

function run(command, args, cwd) {
  const res = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    env: { ...process.env, RUSTFLAGS: mergedRustflags },
  });
  if (res.error) {
    console.error(`Failed to run ${command}: ${res.error.message}`);
    process.exit(1);
  }
  if (res.status !== 0) {
    process.exit(res.status ?? 1);
  }
}

run(
  "cargo",
  [
    "build",
    "--manifest-path",
    path.join(repoRoot, "Cargo.toml"),
    "-p",
    "rustyhead-wasm",
    "--target",
    "wasm32-unknown-unknown",
    "--release",
  ],
  webDir,
);

run(
  "wasm-bindgen",
  [
    "--target",
    "web",
    "--no-typescript",
    "--out-dir",
    path.join(webDir, "public", "wasm"),
    "--out-name",
    "rustyhead_wasm",
    path.join(
      repoRoot,
      "target",
      "wasm32-unknown-unknown",
      "release",
      "rustyhead_wasm.wasm",
    ),
  ],
  webDir,
);
