//! `rustyhead-server` library entry point exporting the Axum router for both binary and tests.

pub mod config;
pub mod protocol;
pub mod registry;
pub mod room;
pub mod ws;

use axum::extract::State;
use axum::http::Method;
use axum::routing::get;
use axum::{Json, Router};
use config::ServerConfig;
use registry::RoomRegistry;
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;
use tower_http::cors::{Any, CorsLayer};

/// Builds the Axum HTTP/WebSocket router backed by a shared `RoomRegistry`.
pub fn build_router(config: ServerConfig, shutdown: CancellationToken) -> (Router, RoomRegistry) {
    let cors = if config.allowed_origins.is_empty() {
        CorsLayer::new()
            .allow_origin(Any)
            .allow_methods([Method::GET, Method::OPTIONS])
    } else {
        let origins: Vec<_> = config
            .allowed_origins
            .iter()
            .filter_map(|o| o.parse().ok())
            .collect();
        CorsLayer::new()
            .allow_origin(origins)
            .allow_methods([Method::GET, Method::OPTIONS])
    };

    let registry = RoomRegistry::new(config, shutdown);
    let router = Router::new()
        .route("/healthz", get(healthz_handler))
        .route("/api/rooms", get(public_rooms_handler))
        .route("/ws", get(ws::ws_upgrade_handler))
        .layer(cors)
        .with_state(registry.clone());

    (router, registry)
}

async fn healthz_handler(State(registry): State<RoomRegistry>) -> Json<Value> {
    Json(json!({
        "status": "ok",
        "rooms": registry.room_count(),
    }))
}

async fn public_rooms_handler(State(registry): State<RoomRegistry>) -> Json<Value> {
    Json(json!({
        "rooms": registry.list_public_rooms(),
    }))
}
