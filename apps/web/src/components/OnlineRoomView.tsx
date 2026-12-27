"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Crown,
  Flame,
  Globe,
  Layers,
  Lock,
  Play,
  Users,
  Wifi,
} from "lucide-react";
import { audioEngine } from "@/lib/audio";
import { DICTIONARIES } from "@/lib/i18n";
import { type OnlineClientState } from "@/lib/online-client";
import { FELT_CATALOG } from "@/lib/progression";
import { useProfileStore } from "@/store/useProfileStore";
import {
  BOT_ROSTER,
  buildPresetRules,
  type HouseRules,
  type RulePreset,
} from "@/types/game";

interface OnlineRoomViewProps {
  onlineState: OnlineClientState;
  onConfigure: (params: {
    rules: HouseRules;
    seatCount: number;
    fillBots: boolean;
    isPublic: boolean;
  }) => void;
  onSetReady: (ready: boolean) => void;
  onStartMatch: () => void;
  onLeaveRoom: () => void;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || "PL";
}

export function OnlineRoomView({
  onlineState,
  onConfigure,
  onSetReady,
  onStartMatch,
  onLeaveRoom,
}: OnlineRoomViewProps) {
  const locale = useProfileStore((s) => s.locale);
  const profile = useProfileStore((s) => s.profile);
  const dict = DICTIONARIES[locale];
  const equippedFelt =
    FELT_CATALOG.find((f) => f.id === profile.equippedFelt) ?? FELT_CATALOG[0]!;

  const [copied, setCopied] = useState(false);

  const room = onlineState.room;
  const youSeatId = onlineState.youSeatId;

  useEffect(() => {
    audioEngine.setIntensity("lobby");
  }, []);

  if (!room || youSeatId === null) return null;

  const isHost = youSeatId === room.host_seat_id;
  const isStrict = room.rules.strict_mode;
  const youSeat = room.seats.find((s) => s.seat_id === youSeatId);
  const humanCount = room.seats.filter((s) => s.is_human).length;
  const allGuestsReady = room.seats
    .filter((s) => s.is_human && !s.is_host && s.presence === "connected")
    .every((s) => s.ready);
  const canDeal =
    isHost && allGuestsReady && (room.fill_bots || humanCount >= 2);

  const oneDeckDisabled = room.max_seats === 6 && !room.rules.joker_enabled;
  const effectiveDeckChoice: 0 | 1 | 2 =
    oneDeckDisabled && room.rules.deck_count === 1
      ? 2
      : ((room.rules.deck_count === 1 || room.rules.deck_count === 2
          ? room.rules.deck_count
          : 0) as 0 | 1 | 2);

  const pushConfig = (patch: {
    rules?: HouseRules;
    seatCount?: number;
    fillBots?: boolean;
    isPublic?: boolean;
  }) => {
    onConfigure({
      rules: patch.rules ?? room.rules,
      seatCount: patch.seatCount ?? room.max_seats,
      fillBots: patch.fillBots ?? room.fill_bots,
      isPublic: patch.isPublic ?? room.is_public,
    });
  };

  const handleCopyInvite = async () => {
    audioEngine.play("ui_click");
    const inviteUrl = `${window.location.origin}/?room=${room.code}`;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback: copy failed in restricted context
    }
  };

  const presetLabel = dict.lobby.presets[room.rules.preset].label;

  return (
    <div
      data-strict={isStrict ? "true" : undefined}
      className="poker-room-floor flex flex-1 flex-col items-center justify-between px-3 py-4 sm:px-6 sm:py-5"
    >
      {/* Top Parlor Utility Strip */}
      <div className="relative z-20 mx-auto mb-3 flex w-full max-w-5xl flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            audioEngine.play("ui_click");
            onLeaveRoom();
          }}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[rgba(212,168,87,0.28)] bg-[#140e0a]/90 px-3.5 text-xs font-semibold text-[#e6dac3] transition-colors hover:border-[#d4a857]/65 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          {dict.online.leaveRoom}
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-[#d4a857]/45 bg-[#19120d]/95 px-4 font-mono-tabular text-xs font-bold tracking-[0.16em] text-[#f6f0e2]">
            <span className="text-[10px] font-semibold tracking-wider text-[#cbbda3] uppercase">
              {dict.online.roomCode}
            </span>
            <span data-testid="room-code-value" className="text-[#e2bd72]">
              {room.code}
            </span>
          </span>

          <button
            type="button"
            onClick={handleCopyInvite}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-full border border-[#d4a857]/40 bg-[#251a11] px-3.5 text-xs font-semibold text-[#f6f0e2] transition-colors hover:border-[#e2bd72] hover:bg-[#312215]"
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[#86efac]" aria-hidden="true" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
            )}
            <span>{copied ? dict.online.copiedInvite : dict.online.copyInvite}</span>
          </button>

          <span
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 font-mono-tabular text-[11px] font-semibold ${
              onlineState.status === "connected"
                ? "border-[#4ade80]/35 bg-[#102418]/90 text-[#86efac]"
                : "border-[#fb923c]/55 bg-[#2e140a]/90 text-[#fed7aa]"
            }`}
          >
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {onlineState.status === "connected"
                ? onlineState.latencyMs !== null
                  ? `${onlineState.latencyMs}ms`
                  : "Live"
                : dict.online.reconnectingBanner}
            </span>
          </span>
        </div>
      </div>

      {/* Diegetic Poker-Club Waiting Room */}
      <div className="poker-table-rail mx-auto flex w-full max-w-[1160px] flex-1 flex-col">
        <div className="poker-table-bezel flex flex-1 flex-col">
          <div
            className="poker-table-felt flex flex-1 flex-col items-center justify-between px-4 py-7 sm:px-10 sm:py-9 lg:px-14"
            style={
              {
                "--felt-center": equippedFelt.centerColor,
                "--felt-edge": equippedFelt.edgeColor,
              } as React.CSSProperties
            }
          >
            {/* Seated Player Arc */}
            <div className="relative z-10 flex w-full max-w-4xl flex-col items-center">
              <div className="text-center">
                <p className="font-mono-tabular text-[11px] font-semibold tracking-[0.22em] text-[#e2bd72]/80 uppercase">
                  {room.is_public ? dict.online.publicTable : dict.online.privateTable} ·{" "}
                  {humanCount}/{room.max_seats}
                </p>
                <h1 className="font-display mt-1 text-3xl font-extrabold tracking-tight text-[#f6f0e2] sm:text-4xl">
                  {room.is_public ? dict.online.publicWaitingTitle : dict.online.waitingTitle}
                </h1>
              </div>

              <div
                aria-label="Room seats"
                className={`mt-6 grid w-full grid-cols-1 gap-3 ${
                  room.seats.length <= 2 || room.seats.length === 4
                    ? "max-w-2xl sm:grid-cols-2"
                    : "sm:grid-cols-3"
                }`}
              >
                {room.seats.map((seat) => {
                  const isYou = seat.seat_id === youSeatId;
                  const botMeta = seat.bot_profile
                    ? BOT_ROSTER.find((b) => b.profile === seat.bot_profile)
                    : null;
                  const isOpen = seat.presence === "open";

                  return (
                    <div
                      key={seat.seat_id}
                      className={`flex items-center justify-between gap-2 rounded-2xl border px-3.5 py-3 shadow-md backdrop-blur-xs ${
                        isOpen
                          ? "border-dashed border-[#e2bd72]/24 bg-black/18 text-[#cbbda3]/70"
                          : isYou
                            ? "border-[#e2bd72]/80 bg-[#261a10]/95 text-[#f6f0e2]"
                            : seat.is_human
                              ? "border-[rgba(212,168,87,0.34)] bg-[#17100b]/92 text-[#f6f0e2]"
                              : "border-[rgba(212,168,87,0.2)] bg-[#140e0a]/78 text-[#dfd3bc]"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-bold ${
                            isOpen
                              ? "border-[#e2bd72]/20 bg-black/20 text-[#9e8e74]"
                              : seat.is_host
                                ? "border-[#e2bd72] bg-[#a94712] text-[#fffbf4]"
                                : seat.is_human
                                  ? "border-[#d4a857]/55 bg-[#291e14] text-[#e2bd72]"
                                  : "border-[#d4a857]/25 bg-[#1c1510] text-[#cbbda3]"
                          }`}
                        >
                          {isOpen ? (
                            <Users className="h-4 w-4" aria-hidden="true" />
                          ) : seat.is_host ? (
                            <Crown className="h-4 w-4" aria-hidden="true" />
                          ) : seat.is_human ? (
                            <span>{initialsOf(seat.name)}</span>
                          ) : (
                            <span>{botMeta?.monogram ?? "AI"}</span>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">
                            {isOpen
                              ? dict.online.openSeat
                              : isYou
                                ? `${seat.name} (${dict.table.you})`
                                : seat.name}
                          </p>
                          <p className="text-[11px] text-[#cbbda3]">
                            {isOpen
                              ? `${locale === "es" ? "Asiento" : "Seat"} #${seat.seat_id + 1}`
                              : seat.is_host
                                ? dict.online.hostBadge
                                : seat.is_human
                                  ? seat.ready
                                    ? dict.online.readyLabel
                                    : dict.online.notReadyLabel
                                  : dict.online.botBadge}
                          </p>
                        </div>
                      </div>

                      {!isOpen ? (
                        <span
                          className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                            seat.is_human
                              ? seat.ready
                                ? "border border-[#4ade80]/45 bg-[#133020] text-[#86efac]"
                                : "border border-[#d4a857]/30 bg-[#241b13] text-[#cbbda3]"
                              : "border border-[#d4a857]/25 bg-[#1f1710] text-[#cbbda3]"
                          }`}
                        >
                          {seat.is_human
                            ? seat.ready
                              ? dict.online.readyLabel
                              : dict.online.notReadyLabel
                            : dict.online.botBadge}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {onlineState.lastError ? (
                <div className="mt-4 rounded-xl border border-[#dc4a24]/60 bg-[#2b110c]/95 px-4 py-2 text-xs font-medium text-[#fecaca]">
                  {onlineState.lastError.message}
                </div>
              ) : null}
            </div>

            {/* Center felt summary */}
            <div className="relative z-10 my-5 flex flex-wrap items-center justify-center gap-2 text-xs text-[#e5d9c3]">
              <span className="rounded-full border border-[#d4a857]/35 bg-[#150f0b]/85 px-3.5 py-1 font-semibold">
                {presetLabel}
              </span>
              {isStrict ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#fb923c]/55 bg-[#2e1107]/92 px-3 py-1 font-mono-tabular font-bold text-[#fed7aa]">
                  <Flame className="h-3.5 w-3.5 text-[#fb923c]" aria-hidden="true" />
                  {dict.table.strictBadge} · +25%
                </span>
              ) : null}
            </div>

            {/* Bottom Walnut Dealer's Rail (Host Config or Guest Ready Bar) */}
            <section
              aria-label="Room controls"
              className="relative z-10 w-full max-w-4xl rounded-2xl border border-[#d4a857]/38 bg-[#150f0b]/94 p-4 shadow-[0_20px_44px_-12px_rgba(0,0,0,0.8)] sm:p-5"
            >
              {isHost ? (
                <>
                  <div className="grid gap-4 lg:grid-cols-12 lg:items-end">
                    <fieldset className="border-0 p-0 lg:col-span-3">
                      <legend className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                        <Users className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                        {dict.lobby.players}
                      </legend>
                      <div className="mt-2 grid grid-cols-5 gap-1">
                        {[2, 3, 4, 5, 6].map((n) => (
                          <button
                            key={n}
                            type="button"
                            disabled={n < humanCount}
                            onClick={() => {
                              audioEngine.play("ui_click");
                              pushConfig({ seatCount: n });
                            }}
                            aria-pressed={room.max_seats === n}
                            className={`min-h-[40px] rounded-lg border font-mono-tabular text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-35 ${
                              room.max_seats === n
                                ? "border-[#e2bd72] bg-[#2e2115] text-[#f6f0e2]"
                                : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:text-[#f6f0e2]"
                            }`}
                          >
                            {n}P
                          </button>
                        ))}
                      </div>
                    </fieldset>

                    <fieldset className="border-0 p-0 lg:col-span-4">
                      <legend className="text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                        {dict.lobby.preset}
                      </legend>
                      <div className="mt-2 grid grid-cols-3 gap-1">
                        {(
                          [
                            "chilean_classic",
                            "international_palace",
                            "chaos_sobremesa",
                          ] as RulePreset[]
                        ).map((p) => {
                          const active = room.rules.preset === p;
                          const shortLabel =
                            p === "chilean_classic"
                              ? locale === "es"
                                ? "Clásico"
                                : "Classic"
                              : p === "international_palace"
                                ? "Palace"
                                : locale === "es"
                                  ? "Caos"
                                  : "Chaos";
                          return (
                            <button
                              key={p}
                              type="button"
                              onClick={() => {
                                audioEngine.play("ui_click");
                                const nextRules = {
                                  ...buildPresetRules(p),
                                  deck_count: room.rules.deck_count,
                                  strict_mode: room.rules.strict_mode,
                                };
                                pushConfig({ rules: nextRules });
                              }}
                              aria-pressed={active}
                              className={`min-h-[40px] rounded-lg border px-2 text-xs font-bold transition-colors ${
                                active
                                  ? "border-[#e2bd72] bg-[#2e2115] text-[#f6f0e2]"
                                  : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:text-[#f6f0e2]"
                              }`}
                            >
                              {shortLabel}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>

                    <fieldset className="border-0 p-0 lg:col-span-2">
                      <legend className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#cbbda3] uppercase">
                        <Layers className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                        {dict.lobby.decks}
                      </legend>
                      <div className="mt-2 grid grid-cols-3 gap-1">
                        {(
                          [
                            [0, dict.lobby.deckAuto],
                            [1, "1"],
                            [2, "2"],
                          ] as const
                        ).map(([val, label]) => (
                          <button
                            key={val}
                            type="button"
                            disabled={val === 1 && oneDeckDisabled}
                            onClick={() => {
                              audioEngine.play("ui_click");
                              pushConfig({
                                rules: { ...room.rules, deck_count: val },
                              });
                            }}
                            aria-pressed={effectiveDeckChoice === val}
                            className={`min-h-[40px] rounded-lg border text-xs font-bold transition-colors disabled:opacity-35 ${
                              effectiveDeckChoice === val
                                ? "border-[#e2bd72] bg-[#2e2115] text-[#f6f0e2]"
                                : "border-[rgba(212,168,87,0.18)] bg-[#1d1611] text-[#cbbda3] hover:text-[#f6f0e2]"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </fieldset>

                    <div className="lg:col-span-3">
                      <button
                        type="button"
                        disabled={!canDeal}
                        onClick={() => {
                          audioEngine.setIntensity("normal", { strict: isStrict });
                          audioEngine.play(isStrict ? "strict_deal" : "deal_riffle");
                          onStartMatch();
                        }}
                        className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#a94712] px-5 py-2.5 text-sm font-bold text-[#fffbf4] shadow-lg transition-colors hover:bg-[#bd5217] disabled:cursor-not-allowed disabled:bg-[#3a2a1e] disabled:text-[#a9987d]"
                      >
                        <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                        <span>
                          {isStrict ? dict.lobby.dealStrictMatch : dict.lobby.dealMatch}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Host secondary toggles: Normal|Strict + Fill Bots + Private|Public */}
                  <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(212,168,87,0.14)] pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="inline-flex rounded-lg border border-[rgba(212,168,87,0.22)] bg-[#110c09] p-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.play("ui_toggle");
                            pushConfig({
                              rules: { ...room.rules, strict_mode: false },
                            });
                          }}
                          className={`min-h-[30px] rounded-md px-2.5 text-xs font-bold ${
                            !isStrict
                              ? "bg-[#2e2115] text-[#f6f0e2] ring-1 ring-[#e2bd72]/70"
                              : "text-[#cbbda3]"
                          }`}
                        >
                          {dict.lobby.modeNormal}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            audioEngine.play("ui_toggle");
                            pushConfig({
                              rules: { ...room.rules, strict_mode: true },
                            });
                          }}
                          className={`inline-flex min-h-[30px] items-center gap-1 rounded-md px-2.5 text-xs font-bold ${
                            isStrict
                              ? "bg-[#431508] text-[#ffedd5] ring-1 ring-[#fb923c]/80"
                              : "text-[#cbbda3]"
                          }`}
                        >
                          <Flame className="h-3 w-3 text-[#fb923c]" aria-hidden="true" />
                          {dict.lobby.modeStrict}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.play("ui_toggle");
                          pushConfig({ fillBots: !room.fill_bots });
                        }}
                        aria-pressed={room.fill_bots}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          room.fill_bots
                            ? "border-[#e2bd72]/65 bg-[#291e14] text-[#f6f0e2]"
                            : "border-[rgba(212,168,87,0.2)] bg-[#1a130e] text-[#cbbda3]"
                        }`}
                      >
                        <Bot className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                        {dict.online.fillWithBots}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          audioEngine.play("ui_toggle");
                          pushConfig({ isPublic: !room.is_public });
                        }}
                        aria-pressed={room.is_public}
                        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                          room.is_public
                            ? "border-[#5eead4]/55 bg-[#0e2a26] text-[#ccfbf1]"
                            : "border-[rgba(212,168,87,0.2)] bg-[#1a130e] text-[#cbbda3]"
                        }`}
                      >
                        {room.is_public ? (
                          <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-[#d4a857]" aria-hidden="true" />
                        )}
                        {room.is_public ? dict.online.publicTable : dict.online.privateTable}
                      </button>
                    </div>

                    {!allGuestsReady ? (
                      <span className="text-xs text-[#fbbf24]">
                        {locale === "es"
                          ? "Esperando a que todos marquen Listo..."
                          : "Waiting for all guests to mark Ready..."}
                      </span>
                    ) : !room.fill_bots && humanCount < 2 ? (
                      <span className="text-xs text-[#fbbf24]">
                        {locale === "es"
                          ? "Comparte el link o activa Bots para repartir."
                          : "Share invite link or enable Bots to deal."}
                      </span>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#cbbda3]">
                    <p className="font-semibold text-[#f6f0e2]">
                      {presetLabel} · {room.max_seats}P{" "}
                      {isStrict ? `· ${dict.table.strictBadge}` : ""}
                    </p>
                    <p className="mt-0.5">{dict.lobby.presets[room.rules.preset].blurb}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      audioEngine.play("ui_toggle");
                      onSetReady(!youSeat?.ready);
                    }}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold shadow-md transition-colors ${
                      youSeat?.ready
                        ? "border border-[#4ade80]/55 bg-[#143322] text-[#bbf7d0] hover:bg-[#1a402b]"
                        : "bg-[#a94712] text-[#fffbf4] hover:bg-[#bd5217]"
                    }`}
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {youSeat?.ready ? dict.online.unmarkReady : dict.online.markReady}
                    </span>
                  </button>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
