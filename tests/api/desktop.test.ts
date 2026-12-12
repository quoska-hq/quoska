import { describe, expect, it } from "vitest";
import { desktopAction, isDesktopRedirect } from "@/types/desktop";

describe("desktop boundaries", () => {
  it("only accepts explicit loopback callback URLs", () => {
    expect(isDesktopRedirect("http://127.0.0.1:50501/connected")).toBe(true);
    for (const host of [
      "localhost:3000",
      "127.1:4000",
      "127.0.0.1:99999",
      "127.0.0.1:80",
      "127.0.0.1.example.org:3000",
      "127.0.0.1:4000@evil.org",
      "127.0.0.1:3000/other?next=",
    ]) {
      expect(isDesktopRedirect("http://" + host + "/connected")).toBe(false);
    }
  });
  it("requires a decision ID and never accepts a client timestamp", () => {
    const id = "bbbbbbbb-1111-4111-a111-aaaaaaaaaaaa";
    expect(desktopAction.safeParse({ action: "continue", questionId: id }).success).toBe(true);
    for (const input of [
      { action: "finish" },
      { action: "sync", now: 1234 },
      { action: "pause" },
      { action: "finish", questionId: id, clockOut: "2026-10-12T10:00:00Z" },
    ]) {
      expect(desktopAction.safeParse(input).success).toBe(false);
    }
  });
});
