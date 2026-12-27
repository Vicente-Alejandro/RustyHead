//! WebSocket upgrade handler, per-connection rate limiter, and command router.

use crate::protocol::{normalize_room_code, sanitize_nickname, ClientMsg, ServerMsg};
use crate::registry::{RoomHandle, RoomRegistry};
use crate::room::RoomCmd;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::{ConnectInfo, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::IntoResponse;
use futures_util::{SinkExt, StreamExt};
use std::net::{IpAddr, SocketAddr};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;
use tokio::sync::{mpsc, oneshot};

static NEXT_CONN_ID: AtomicU64 = AtomicU64::new(1);

struct TokenBucket {
    tokens: f64,
    capacity: f64,
    refill_per_sec: f64,
    last_refill: Instant,
}

impl TokenBucket {
    fn new(rate_per_sec: u32, burst: u32) -> Self {
        Self {
            tokens: f64::from(burst),
            capacity: f64::from(burst),
            refill_per_sec: f64::from(rate_per_sec.max(1)),
            last_refill: Instant::now(),
        }
    }

    fn allow(&mut self) -> bool {
        let now = Instant::now();
        let elapsed = now.duration_since(self.last_refill).as_secs_f64();
        self.last_refill = now;
        self.tokens = (self.tokens + elapsed * self.refill_per_sec).min(self.capacity);
        if self.tokens >= 1.0 {
            self.tokens -= 1.0;
            true
        } else {
            false
        }
    }
}

struct ActiveSession {
    room: RoomHandle,
}

/// Axum HTTP upgrade handler for `GET /ws`.
pub async fn ws_upgrade_handler(
    ws: WebSocketUpgrade,
    headers: HeaderMap,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    State(registry): State<RoomRegistry>,
) -> impl IntoResponse {
    let origin = headers.get(header::ORIGIN).and_then(|v| v.to_str().ok());
    if !registry.config().is_origin_allowed(origin) {
        return StatusCode::FORBIDDEN.into_response();
    }
    if registry.shutdown_token().is_cancelled() {
        return StatusCode::SERVICE_UNAVAILABLE.into_response();
    }

    let max_bytes = registry.config().max_ws_frame_bytes;
    let client_ip = addr.ip();
    ws.max_message_size(max_bytes)
        .on_upgrade(move |socket| handle_socket(socket, client_ip, registry))
        .into_response()
}

async fn handle_socket(socket: WebSocket, client_ip: IpAddr, registry: RoomRegistry) {
    let conn_id = NEXT_CONN_ID.fetch_add(1, Ordering::Relaxed);
    let (mut ws_tx, mut ws_rx) = socket.split();
    let (out_tx, mut out_rx) = mpsc::channel::<ServerMsg>(64);

    let writer_task = tokio::spawn(async move {
        while let Some(msg) = out_rx.recv().await {
            match serde_json::to_string(&msg) {
                Ok(text) => {
                    if ws_tx.send(Message::Text(text.into())).await.is_err() {
                        break;
                    }
                }
                Err(_) => break,
            }
        }
    });

    let mut bucket = TokenBucket::new(
        registry.config().max_msgs_per_sec,
        registry.config().msg_burst_capacity,
    );
    let max_frame = registry.config().max_ws_frame_bytes;
    let mut active: Option<ActiveSession> = None;

    while let Some(Ok(frame)) = ws_rx.next().await {
        match frame {
            Message::Text(text) => {
                if text.len() > max_frame {
                    let _ = out_tx.try_send(ServerMsg::Error {
                        code: "frame_too_large".to_string(),
                        message: "Message exceeds maximum frame size.".to_string(),
                    });
                    break;
                }
                if !bucket.allow() {
                    let _ = out_tx.try_send(ServerMsg::Error {
                        code: "rate_limited".to_string(),
                        message: "Too many messages per second.".to_string(),
                    });
                    continue;
                }

                let parsed: ClientMsg = match serde_json::from_str(&text) {
                    Ok(m) => m,
                    Err(err) => {
                        let _ = out_tx.try_send(ServerMsg::Error {
                            code: "bad_payload".to_string(),
                            message: format!("Invalid command payload: {err}"),
                        });
                        continue;
                    }
                };

                process_client_msg(parsed, client_ip, conn_id, &registry, &out_tx, &mut active)
                    .await;
            }
            Message::Close(_) => break,
            Message::Ping(_) | Message::Pong(_) => {}
            Message::Binary(_) => {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "unsupported_frame".to_string(),
                    message: "Binary frames are not supported.".to_string(),
                });
            }
        }
    }

    if let Some(session) = active.take() {
        let _ = session.room.tx.send(RoomCmd::Disconnect { conn_id }).await;
    }

    drop(out_tx);
    let _ = writer_task.await;
}

async fn process_client_msg(
    msg: ClientMsg,
    client_ip: IpAddr,
    conn_id: u64,
    registry: &RoomRegistry,
    out_tx: &mpsc::Sender<ServerMsg>,
    active: &mut Option<ActiveSession>,
) {
    match msg {
        ClientMsg::Ping { t } => {
            let _ = out_tx.try_send(ServerMsg::Pong { t });
        }

        ClientMsg::ListPublicRooms => {
            let rooms = registry.list_public_rooms();
            let _ = out_tx.try_send(ServerMsg::PublicRooms { rooms });
        }

        ClientMsg::CreateRoom {
            nickname,
            rules,
            seat_count,
            fill_bots,
            is_public,
        } => {
            if let Some(prev) = active.take() {
                let _ = prev.room.tx.send(RoomCmd::Leave { conn_id }).await;
            }
            let Some(clean_name) = sanitize_nickname(&nickname) else {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "invalid_nickname".to_string(),
                    message: "Nickname must be 1 to 18 visible characters.".to_string(),
                });
                return;
            };

            match registry.create_room(
                client_ip,
                clean_name,
                rules,
                seat_count,
                fill_bots,
                is_public,
                out_tx.clone(),
                conn_id,
            ) {
                Ok((handle, _token)) => {
                    *active = Some(ActiveSession { room: handle });
                }
                Err((code, message)) => {
                    let _ = out_tx.try_send(ServerMsg::Error { code, message });
                }
            }
        }

        ClientMsg::JoinRoom { code, nickname } => {
            if let Some(prev) = active.take() {
                let _ = prev.room.tx.send(RoomCmd::Leave { conn_id }).await;
            }
            let Some(clean_name) = sanitize_nickname(&nickname) else {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "invalid_nickname".to_string(),
                    message: "Nickname must be 1 to 18 visible characters.".to_string(),
                });
                return;
            };
            let norm = normalize_room_code(&code);
            let Some(handle) = registry.get_room(&norm) else {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "room_not_found".to_string(),
                    message: format!("No active table found with code '{norm}'."),
                });
                return;
            };

            let (reply_tx, reply_rx) = oneshot::channel();
            if handle
                .tx
                .send(RoomCmd::Join {
                    nickname: clean_name,
                    tx: out_tx.clone(),
                    conn_id,
                    reply: reply_tx,
                })
                .await
                .is_err()
            {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "room_closed".to_string(),
                    message: "Table closed while joining.".to_string(),
                });
                return;
            }
            match reply_rx.await {
                Ok(Ok(_binding)) => {
                    *active = Some(ActiveSession { room: handle });
                }
                Ok(Err((code, message))) => {
                    let _ = out_tx.try_send(ServerMsg::Error { code, message });
                }
                Err(_) => {
                    let _ = out_tx.try_send(ServerMsg::Error {
                        code: "room_closed".to_string(),
                        message: "Table closed while joining.".to_string(),
                    });
                }
            }
        }

        ClientMsg::Reconnect { code, seat_token } => {
            if let Some(prev) = active.take() {
                let _ = prev.room.tx.send(RoomCmd::Disconnect { conn_id }).await;
            }
            let norm = normalize_room_code(&code);
            let Some(handle) = registry.get_room(&norm) else {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "room_not_found".to_string(),
                    message: format!("Table '{norm}' is no longer active."),
                });
                return;
            };
            let (reply_tx, reply_rx) = oneshot::channel();
            if handle
                .tx
                .send(RoomCmd::Reconnect {
                    seat_token,
                    tx: out_tx.clone(),
                    conn_id,
                    reply: reply_tx,
                })
                .await
                .is_err()
            {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "room_closed".to_string(),
                    message: "Table closed.".to_string(),
                });
                return;
            }
            match reply_rx.await {
                Ok(Ok(_binding)) => {
                    *active = Some(ActiveSession { room: handle });
                }
                Ok(Err((code, message))) => {
                    let _ = out_tx.try_send(ServerMsg::Error { code, message });
                }
                Err(_) => {
                    let _ = out_tx.try_send(ServerMsg::Error {
                        code: "room_closed".to_string(),
                        message: "Table closed.".to_string(),
                    });
                }
            }
        }

        ClientMsg::ConfigureRoom {
            rules,
            seat_count,
            fill_bots,
            is_public,
        } => {
            let Some(session) = active.as_ref() else {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "not_in_room".to_string(),
                    message: "Join or host a room first.".to_string(),
                });
                return;
            };
            let _ = session
                .room
                .tx
                .send(RoomCmd::Configure {
                    conn_id,
                    rules,
                    seat_count,
                    fill_bots,
                    is_public,
                })
                .await;
        }

        ClientMsg::SetReady { ready } => {
            let Some(session) = active.as_ref() else {
                return;
            };
            let _ = session
                .room
                .tx
                .send(RoomCmd::SetReady { conn_id, ready })
                .await;
        }

        ClientMsg::StartMatch => {
            let Some(session) = active.as_ref() else {
                return;
            };
            let _ = session.room.tx.send(RoomCmd::StartMatch { conn_id }).await;
        }

        ClientMsg::GameAction {
            action,
            expected_seq,
        } => {
            let Some(session) = active.as_ref() else {
                let _ = out_tx.try_send(ServerMsg::Error {
                    code: "not_in_room".to_string(),
                    message: "You are not seated at a table.".to_string(),
                });
                return;
            };
            let _ = session
                .room
                .tx
                .send(RoomCmd::GameAction {
                    conn_id,
                    action,
                    expected_seq,
                })
                .await;
        }

        ClientMsg::VoteRematch => {
            let Some(session) = active.as_ref() else {
                return;
            };
            let _ = session.room.tx.send(RoomCmd::VoteRematch { conn_id }).await;
        }

        ClientMsg::ReturnToRoom => {
            let Some(session) = active.as_ref() else {
                return;
            };
            let _ = session
                .room
                .tx
                .send(RoomCmd::ReturnToRoom { conn_id })
                .await;
        }

        ClientMsg::LeaveRoom => {
            if let Some(session) = active.take() {
                let _ = session.room.tx.send(RoomCmd::Leave { conn_id }).await;
            }
        }
    }
}
