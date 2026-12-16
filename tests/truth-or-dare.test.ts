import { describe, expect, it } from "vitest";
import {
  dareCards,
  decks,
  drawPrompt,
  wheelRotation,
} from "../src/truthOrDareDecks";

describe("truth or dare", () => {
  it("has truths and dares for every level", () => {
    for (const level of Object.values(decks)) {
      expect(level.truth.length).toBeGreaterThan(0);
      expect(level.dare.length).toBeGreaterThan(0);
    }
    for (const mode of Object.values(dareCards))
      for (const cards of Object.values(mode)) {
        expect(cards.length).toBeGreaterThan(0);
        expect(new Set(cards).size).toBe(cards.length);
      }
  });
  it("asks for consent on every in-person spicy card", () => {
    for (const card of dareCards.inPerson.spicy)
      expect(card).toMatch(/\b(if|choice|agree|say no|willing|want)\b/i);
  });
  it("does not repeat a prompt until the deck is used up", () => {
    const pool = decks.easy.truth,
      used = new Set<string>();
    const first = pool.map(() => drawPrompt(pool, used));
    expect(new Set(first).size).toBe(pool.length);
    expect(pool).toContain(drawPrompt(pool, used));
    expect(used.size).toBe(1);
  });
});

describe("name wheel", () => {
  it("lands the chosen slice under the pointer after full spins", () => {
    for (const [from, index, count] of [
      [0, 0, 4],
      [1890, 2, 3],
      [725, 4, 5],
    ]) {
      const to = wheelRotation(from, index, count);
      expect(to - from).toBeGreaterThanOrEqual(5 * 360 - 360);
      // Slice centre (index + 0.5) * size, rotated by `to`, sits at 0°.
      expect((((index + 0.5) * 360) / count + to) % 360).toBeCloseTo(0);
    }
  });
});
