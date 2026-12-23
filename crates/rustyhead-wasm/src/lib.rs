//! WebAssembly bridge exposing deterministic `rustyhead-core` match sessions over JSON.

use rustyhead_core::{GameAction, GameState, MatchConfig};
use wasm_bindgen::prelude::*;

/// Stateful WASM handle encapsulating an authoritative `rustyhead-core` match.
///
/// All inputs and outputs cross the JS/WASM boundary as UTF-8 JSON strings so
/// TypeScript consumers can validate snapshots strictly with Zod without relying
/// on bundler-specific WASM loader plugins.
#[wasm_bindgen]
pub struct WasmGameEngine {
    state: GameState,
}

#[wasm_bindgen]
impl WasmGameEngine {
    /// Creates a new match from a JSON-encoded `MatchConfig`.
    #[wasm_bindgen(constructor)]
    pub fn new(config_json: &str) -> Result<WasmGameEngine, JsValue> {
        let config: MatchConfig = serde_json::from_str(config_json)
            .map_err(|err| JsValue::from_str(&format!("invalid MatchConfig JSON: {err}")))?;
        let state = GameState::new(config)
            .map_err(|err| JsValue::from_str(&format!("engine initialization failed: {err}")))?;
        Ok(Self { state })
    }

    /// Returns the current fog-of-war-safe `GameSnapshot` as JSON.
    pub fn snapshot(&self, mask_opponents: bool) -> Result<String, JsValue> {
        serde_json::to_string(&self.state.snapshot(mask_opponents))
            .map_err(|err| JsValue::from_str(&format!("snapshot serialization failed: {err}")))
    }

    /// Applies a JSON-encoded `GameAction` and returns the updated `GameSnapshot` JSON.
    pub fn apply_action(&mut self, action_json: &str) -> Result<String, JsValue> {
        let action: GameAction = serde_json::from_str(action_json)
            .map_err(|err| JsValue::from_str(&format!("invalid GameAction JSON: {err}")))?;
        self.state
            .apply_action(action)
            .map_err(|err| JsValue::from_str(&err.to_string()))?;
        self.snapshot(true)
    }

    /// Advances a single AI bot turn and returns the updated `GameSnapshot` JSON.
    pub fn step_bot(&mut self) -> Result<String, JsValue> {
        self.state
            .step_bot()
            .map_err(|err| JsValue::from_str(&err.to_string()))?;
        self.snapshot(true)
    }

    /// Instantaneously simulates remaining turns until match end and returns the final snapshot JSON.
    pub fn simulate_to_finish(&mut self) -> Result<String, JsValue> {
        self.state
            .simulate_to_finish()
            .map_err(|err| JsValue::from_str(&err.to_string()))?;
        self.snapshot(true)
    }
}

/// Returns the version string of the compiled `rustyhead-core` WASM module.
#[wasm_bindgen]
pub fn engine_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}
