//! Real WebSocket integration tests proving fog-of-war, anti-cheat, stale-seq protection,
//! host migration, reconnect token reclaim, swap timeout, and frame size limits.

use futures_util::{SinkExt, StreamExt};
use rustyhead_core::{GameEvent, GamePhase, HouseRules, RulePreset};
use rustyhead_server::build_router;
use rustyhead_server::config::ServerConfig;
use rustyhead_server::protocol::{ClientGameAction, ClientMsg, SeatPresence, ServerMsg};
use std::net::SocketAddr;
use std::time::Duration;
use tokio::net::TcpListener;
use tokio_tungstenite::tungstenite::Message;
use tokio_tungstenite::{connect_async, MaybeTlsStream, WebSocketStream};
use tokio_util::sync::CancellationToken;

type WsClient = WebSocketStream<MaybeTlsStream<tokio::net::TcpStream>>;

async fn spawn_test_server(config: ServerConfig) -> (String, CancellationToken) {
    let shutdown = CancellationToken::new();
    let (router, _registry) = build_router(config, shutdown.clone());
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("bind");
    let addr = listener.local_addr().expect("addr");
    tokio::spawn(async move {
        let _ = axum::serve(
            listener,
            router.into_make_service_with_connect_info::<SocketAddr>(),
        )
        .await;
    });
    (format!("ws://{addr}/ws"), shutdown)
}

async fn connect_ws(url: &str) -> WsClient {
    let (ws, _) = connect_async(url).await.expect("ws connect");
    ws
}

async fn send_msg(ws: &mut WsClient, msg: &ClientMsg) {
    let txt = serde_json::to_string(msg).expect("serialize");
    ws.send(Message::Text(txt.into())).await.expect("send");
}

async fn recv_msg(ws: &mut WsClient) -> ServerMsg {
    let raw = tokio::time::timeout(Duration::from_secs(3), async {
        loop {
            match ws.next().await {
                Some(Ok(Message::Text(t))) => return t.to_string(),
                Some(Ok(Message::Ping(_) | Message::Pong(_))) => continue,
                other => panic!("unexpected ws frame: {other:?}"),
            }
        }
    })
    .await
    .expect("timeout waiting for ServerMsg");
    serde_json::from_str(&raw).expect("parse ServerMsg")
}

async fn recv_until<F>(ws: &mut WsClient, mut pred: F) -> ServerMsg
where
    F: FnMut(&ServerMsg) -> bool,
{
    tokio::time::timeout(Duration::from_secs(4), async {
        loop {
            let msg = recv_msg(ws).await;
            if pred(&msg) {
                return msg;
            }
        }
    })
    .await
    .expect("timeout waiting for matching ServerMsg")
}

#[tokio::test]
async fn fog_of_war_stale_seq_fault_and_reconnect_reclaim() {
    let (url, shutdown) = spawn_test_server(ServerConfig::default()).await;
    let mut host = connect_ws(&url).await;
    let mut guest = connect_ws(&url).await;

    let mut rules = HouseRules::from_preset(RulePreset::ChileanClassic);
    rules.strict_mode = true;
    rules.allow_pregame_swap = false;

    // 1. Host creates a 2P public Strict room (no bots).
    send_msg(
        &mut host,
        &ClientMsg::CreateRoom {
            nickname: "Alice".to_string(),
            rules: rules.clone(),
            seat_count: 2,
            fill_bots: false,
            is_public: true,
        },
    )
    .await;

    let (code, _host_token) = match recv_msg(&mut host).await {
        ServerMsg::RoomState {
            room,
            you_seat_id,
            seat_token,
        } => {
            assert_eq!(you_seat_id, 0);
            assert!(room.is_public);
            (room.code, seat_token.expect("host token"))
        }
        other => panic!("expected RoomState, got {other:?}"),
    };

    // 2. Guest lists public rooms, sees Host's table, joins, marks Ready.
    send_msg(&mut guest, &ClientMsg::ListPublicRooms).await;
    match recv_msg(&mut guest).await {
        ServerMsg::PublicRooms { rooms } => {
            assert_eq!(rooms.len(), 1);
            assert_eq!(rooms[0].code, code);
        }
        other => panic!("expected PublicRooms, got {other:?}"),
    }

    send_msg(
        &mut guest,
        &ClientMsg::JoinRoom {
            code: code.clone(),
            nickname: "Bob".to_string(),
        },
    )
    .await;
    let guest_token = match recv_msg(&mut guest).await {
        ServerMsg::RoomState {
            you_seat_id,
            seat_token,
            ..
        } => {
            assert_eq!(you_seat_id, 1);
            seat_token.expect("guest token")
        }
        other => panic!("expected guest RoomState, got {other:?}"),
    };

    send_msg(&mut guest, &ClientMsg::SetReady { ready: true }).await;
    // Wait until host observes guest ready
    let _ = recv_until(&mut host, |m| {
        matches!(m, ServerMsg::RoomState { room, .. } if room.seats.get(1).is_some_and(|s| s.ready))
    })
    .await;

    // 3. Host starts match -> BOTH receive fog-of-war GameSnapshot with masked seed & masked opponent hand!
    send_msg(&mut host, &ClientMsg::StartMatch).await;

    let (rev_h, snap_h) =
        match recv_until(&mut host, |m| matches!(m, ServerMsg::GameSnapshot { .. })).await {
            ServerMsg::GameSnapshot { rev, snapshot, .. } => (rev, snapshot),
            _ => unreachable!(),
        };
    let (rev_g, snap_g) =
        match recv_until(&mut guest, |m| matches!(m, ServerMsg::GameSnapshot { .. })).await {
            ServerMsg::GameSnapshot { rev, snapshot, .. } => (rev, snapshot),
            _ => unreachable!(),
        };

    assert_eq!(rev_h, rev_g);
    assert_eq!(snap_h.phase, GamePhase::Playing);
    assert_eq!(
        snap_h.seed, 0,
        "seed must be masked during live online play"
    );
    assert_eq!(
        snap_g.seed, 0,
        "seed must be masked during live online play"
    );
    assert!(matches!(
        snap_h.last_events.first(),
        Some(GameEvent::MatchStarted { seed: 0, .. })
    ));
    assert_eq!(snap_h.players[0].hand.len(), 3);
    assert!(
        snap_h.players[1].hand.is_empty(),
        "host must NEVER receive guest hand"
    );
    assert_eq!(snap_g.players[1].hand.len(), 3);
    assert!(
        snap_g.players[0].hand.is_empty(),
        "guest must NEVER receive host hand"
    );

    // 4. Active player plays a card; opponent sends a STALE expected_seq CallFault -> benign stale_action!
    let (active_ws, other_ws, first_card_id) = if snap_h.current_player_id == 0 {
        (&mut host, &mut guest, snap_h.players[0].hand[0].id)
    } else {
        (&mut guest, &mut host, snap_g.players[1].hand[0].id)
    };

    send_msg(
        active_ws,
        &ClientMsg::GameAction {
            action: ClientGameAction::PlayCards {
                card_ids: vec![first_card_id],
            },
            expected_seq: Some(rev_h),
        },
    )
    .await;

    let new_rev = match recv_until(other_ws, |m| matches!(m, ServerMsg::GameSnapshot { .. })).await
    {
        ServerMsg::GameSnapshot { rev, .. } => rev,
        _ => unreachable!(),
    };
    assert!(new_rev > rev_h);

    // Send CallFault referencing the OLD rev -> MUST return stale_action (zero false penalty!).
    send_msg(
        other_ws,
        &ClientMsg::GameAction {
            action: ClientGameAction::CallFault,
            expected_seq: Some(rev_h),
        },
    )
    .await;
    match recv_until(other_ws, |m| matches!(m, ServerMsg::Error { .. })).await {
        ServerMsg::Error { code, .. } => assert_eq!(code, "stale_action"),
        _ => unreachable!(),
    }

    // 5. Guest disconnects and reconnects on a brand-new WebSocket -> reclaims Seat 1 seamlessly!
    drop(guest);
    let _ = recv_until(&mut host, |m| {
        matches!(
            m,
            ServerMsg::GameSnapshot { room, .. }
                if room.seats.get(1).is_some_and(|s| s.presence == SeatPresence::Reconnecting)
        )
    })
    .await;

    let mut guest_rejoined = connect_ws(&url).await;
    send_msg(
        &mut guest_rejoined,
        &ClientMsg::Reconnect {
            code: code.clone(),
            seat_token: guest_token,
        },
    )
    .await;
    match recv_until(&mut guest_rejoined, |m| {
        matches!(m, ServerMsg::GameSnapshot { .. })
    })
    .await
    {
        ServerMsg::GameSnapshot { snapshot, room, .. } => {
            assert_eq!(snapshot.human_player_id, Some(1));
            assert_eq!(room.seats[1].presence, SeatPresence::Connected);
            assert!(snapshot.players[0].hand.is_empty());
            assert!(!snapshot.players[1].hand.is_empty());
        }
        _ => unreachable!(),
    }

    shutdown.cancel();
}

#[tokio::test]
async fn host_migration_swap_timeout_and_oversize_frame_rejection() {
    let cfg = ServerConfig {
        swap_timeout: Duration::from_millis(160),
        ..ServerConfig::default()
    };
    let (url, shutdown) = spawn_test_server(cfg).await;
    let mut host = connect_ws(&url).await;
    let mut guest = connect_ws(&url).await;

    send_msg(
        &mut host,
        &ClientMsg::CreateRoom {
            nickname: "HostOne".to_string(),
            rules: HouseRules::from_preset(RulePreset::ChileanClassic),
            seat_count: 2,
            fill_bots: true,
            is_public: false,
        },
    )
    .await;
    let code = match recv_msg(&mut host).await {
        ServerMsg::RoomState { room, .. } => room.code,
        other => panic!("expected RoomState, got {other:?}"),
    };

    send_msg(
        &mut guest,
        &ClientMsg::JoinRoom {
            code: code.clone(),
            nickname: "GuestTwo".to_string(),
        },
    )
    .await;
    let _ = recv_msg(&mut guest).await;

    // Host drops in waiting room -> Guest is automatically promoted to seat 0 & host!
    drop(host);
    match recv_until(&mut guest, |m| {
        matches!(m, ServerMsg::RoomState { room, you_seat_id, .. } if room.host_seat_id == *you_seat_id && room.seats.len() == 2)
    })
    .await
    {
        ServerMsg::RoomState {
            room, you_seat_id, ..
        } => {
            assert_eq!(you_seat_id, 0);
            assert_eq!(room.host_seat_id, 0);
        }
        _ => unreachable!(),
    }

    // Promoted Guest (now Host!) starts match with 1 bot -> SwapSetup auto-locks after 160ms!
    send_msg(&mut guest, &ClientMsg::StartMatch).await;
    let snap_swap = recv_until(&mut guest, |m| {
        matches!(m, ServerMsg::GameSnapshot { snapshot, .. } if snapshot.phase == GamePhase::SwapSetup)
    })
    .await;
    assert!(matches!(snap_swap, ServerMsg::GameSnapshot { .. }));

    let snap_playing = recv_until(&mut guest, |m| {
        matches!(m, ServerMsg::GameSnapshot { snapshot, .. } if snapshot.phase == GamePhase::Playing)
    })
    .await;
    assert!(matches!(snap_playing, ServerMsg::GameSnapshot { .. }));

    // Oversized (> 4 KiB) WebSocket frame closes connection cleanly (DoS guard).
    let mut attacker = connect_ws(&url).await;
    let huge = "a".repeat(8192);
    let _ = attacker.send(Message::Text(huge.into())).await;
    let closed_or_err = tokio::time::timeout(Duration::from_secs(2), attacker.next()).await;
    assert!(
        matches!(
            closed_or_err,
            Ok(None | Some(Err(_)) | Some(Ok(Message::Close(_))))
        ),
        "oversize frame must terminate socket, got {closed_or_err:?}"
    );

    shutdown.cancel();
}
