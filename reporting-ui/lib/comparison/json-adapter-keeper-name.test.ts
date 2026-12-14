// Keeper events coded statTypeCode "Save" with the real type in statTypeName.
import { describe, it, expect } from "vitest";
import { defaultMapStatName, defaultMapCategory, jsonEventsToInstances, type JsonEvent } from "./json-adapter";

const ev = (code: string, name: string, uid = 1): JsonEvent => ({
  uid, relativeTime: 10 * uid, statTypeCode: code, statTypeName: name, teamName: "Home", playerNumber: 1,
});

describe("code Save resolves the keeper stat from statTypeName", () => {
  it.each([
    ["Save", "Save", "Saves"],
    ["Save", "Claimed", "Claims"],
    ["Save", "Keeper Throw Successful", "Keeper Throws Successful"],
    ["Save", "Goal Kick Successful", "Goal Kicks Successful"],
    ["save", " goal  kick successful ", "Goal Kicks Successful"],
    ["Save", "Something Else", "Saves"],
    ["Save", "", "Saves"],
    ["Claimed", "Claimed", "Claims"],
    ["KeeperThrowSuccessful", "Keeper Throw Successful", "Keeper Throws Successful"],
    ["GoalKickSuccessful", "Goal Kick Successful", "Goal Kicks Successful"],
  ])("%s | %s -> %s", (code, name, stat) => {
    expect(defaultMapStatName(name, code)).toBe(stat);
  });

  it("Save+name equals the distinct code, including category", () => {
    const a = jsonEventsToInstances([ev("Save", "Claimed")], {})[0];
    const b = jsonEventsToInstances([ev("Claimed", "Claimed")], {})[0];
    expect(a.stat).toBe(b.stat);
    expect(a.category).toBe(b.category);
    expect(defaultMapCategory("Claimed", "Claims")).toBe("Goal Keeper");
  });

  it("does not read the name for any other code", () => {
    expect(defaultMapStatName("Long Pass Successful", "ShortPassEffective")).toBe(
      defaultMapStatName("Short Pass Successful", "ShortPassEffective")
    );
    expect(defaultMapStatName("Claimed", "ShortPassEffective")).not.toBe("Claims");
    expect(defaultMapStatName("Claimed", "Pass")).toBe(defaultMapStatName("Pass", "Pass"));
  });
});
