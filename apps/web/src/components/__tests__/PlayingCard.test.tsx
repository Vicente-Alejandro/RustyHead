import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { PlayingCard } from "@/components/PlayingCard";
import { buildPresetRules, type Card } from "@/types/game";

describe("PlayingCard", () => {
  const tenOfSpades: Card = {
    id: 42,
    rank: "ten",
    suit: "spades",
    deck_index: 0,
  };

  it("renders rank and diegetic power badge for special cards", () => {
    render(
      <PlayingCard
        card={tenOfSpades}
        rules={buildPresetRules("chilean_classic")}
        locale="en"
        playable
      />,
    );

    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.getByText("BURN")).toBeInTheDocument();
  });

  it("renders Spanish Chilean badge label when locale is es", () => {
    render(
      <PlayingCard
        card={tenOfSpades}
        rules={buildPresetRules("chilean_classic")}
        locale="es"
        playable
      />,
    );

    expect(screen.getByText("QUEMA")).toBeInTheDocument();
  });

  it("fires click callback when playable and blocks click when disabled", () => {
    const onPlay = vi.fn();
    const { rerender } = render(
      <PlayingCard
        card={tenOfSpades}
        rules={buildPresetRules("chilean_classic")}
        playable
        onClick={onPlay}
      />,
    );

    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    expect(onPlay).toHaveBeenCalledTimes(1);

    rerender(
      <PlayingCard
        card={tenOfSpades}
        rules={buildPresetRules("chilean_classic")}
        disabled
        onClick={onPlay}
      />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onPlay).toHaveBeenCalledTimes(1);
  });
});
