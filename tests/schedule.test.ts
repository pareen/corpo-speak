import { describe, expect, it } from "vitest";
import { isoWeekKey, weeklyDecision, zonedParts } from "../src/schedule.js";

describe("weekly report clock", () => {
  it("is due on Monday at 09:00 America/New_York and only once that week", () => {
    const mondayMorning = new Date("2026-11-23T14:00:00.000Z");
    const parts = zonedParts(mondayMorning, "America/New_York");
    expect(parts).toMatchObject({ year: 2026, month: 11, day: 23, hour: 9, weekday: 1 });
    const first = weeklyDecision(mondayMorning, null, { weekday: 1, hour: 9, timeZone: "America/New_York" });
    expect(first.due).toBe(true);
    expect(first.weekKey).toBe(isoWeekKey(2026, 11, 23));
    const again = weeklyDecision(mondayMorning, first.weekKey, { weekday: 1, hour: 9, timeZone: "America/New_York" });
    expect(again.due).toBe(false);
    const tuesday = weeklyDecision(new Date("2026-11-24T14:00:00.000Z"), null, {
      weekday: 1,
      hour: 9,
      timeZone: "America/New_York",
    });
    expect(tuesday.due).toBe(false);
  });
});
