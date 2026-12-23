import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { getCardImagePath, PlayingCard } from "@/components/PlayingCard";
import { type Card } from "@/types/game";

describe("PlayingCard", () => {
  const tenOfSpades: Card = {
    id: 42,
    rank: "ten",
    suit: "spades",
    deck_index: 0,
  };

  it("renders press-finished WebP card art with zero helper badge overlays", () => {
    render(<PlayingCard card={tenOfSpades} locale="en" playable />);

    const img = screen.getByRole("img", { name: /10 of spades/i });
    expect(img).toHaveAttribute("src", "/cards/ten_spades.webp");
    expect(screen.queryByText("BURN")).not.toBeInTheDocument();
    expect(screen.queryByText("QUEMA")).not.toBeInTheDocument();
  });

  it("resolves distinct red and black Joker WebP assets", () => {
    expect(
      getCardImagePath({ id: 2, rank: "joker", suit: null, deck_index: 0 }),
    ).toBe("/cards/joker_red.webp");
    expect(
      getCardImagePath({ id: 3, rank: "joker", suit: null, deck_index: 0 }),
    ).toBe("/cards/joker_black.webp");
  });

  it("renders engraved guilloché card back when faceDown", () => {
    const { container } = render(
      <PlayingCard faceDown backId="valparaiso_tiles" locale="es" />,
    );
    const img = container.querySelector("img");
    expect(img).toHaveAttribute("src", "/cards/backs/valparaiso_tiles.webp");
  });

  it("fires click callback when playable and blocks click when disabled", () => {
    const onPlay = vi.fn();
    const { rerender } = render(
      <PlayingCard card={tenOfSpades} playable onClick={onPlay} />,
    );

    const btn = screen.getByRole("button");
    fireEvent.click(btn);
    expect(onPlay).toHaveBeenCalledTimes(1);

    rerender(
      <PlayingCard card={tenOfSpades} disabled onClick={onPlay} />,
    );
    fireEvent.click(screen.getByRole("button"));
    expect(onPlay).toHaveBeenCalledTimes(1);
  });
});
