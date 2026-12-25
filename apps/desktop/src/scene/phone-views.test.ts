import { expect, test } from "vitest";
import { phoneViews, setPhoneState, squaresOf } from "./phone-views.ts";

const phone = { width: 130, height: 282 };

test("the squares of a scanned code start where the camera saw it", () => {
  const squares = squaresOf({ x: 90, y: 240, width: 210, height: 210 });
  expect(squares.length).toBeGreaterThan(200);
  for (const { x, y } of squares) {
    expect(x).toBeGreaterThan(90 / 3);
    expect(x).toBeLessThan(300 / 3);
    expect(y).toBeGreaterThan(240 / 3);
    expect(y).toBeLessThan(450 / 3);
  }
});

test("the house lights up only once a felis answers at the address", () => {
  setPhoneState({ found: false });
  expect(phoneViews.address(phone, 0).houses[0]?.lit).toBe(0);
  setPhoneState({ found: true });
  expect(phoneViews.address(phone, 0).houses[0]?.lit).toBe(1);
});

test("the ground leaves room for a whole house on the smallest phones", () => {
  for (const height of [160, 190, 282]) {
    const { ground, houses } = phoneViews.live({ width: 107, height }, 0);
    const house = houses[0];
    expect(ground).toBeGreaterThan((house?.height ?? 0) * 1.4);
  }
});
