import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { describe, it, expect, afterEach } from "vitest";
import { SkipControls } from "../video/SkipControls";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

function makeVideo(time: number, duration: number, paused: boolean) {
  const v = document.createElement("video");
  let t = time;
  Object.defineProperty(v, "currentTime", { get: () => t, set: (x) => { t = x; }, configurable: true });
  Object.defineProperty(v, "duration", { get: () => duration, configurable: true });
  Object.defineProperty(v, "paused", { get: () => paused, configurable: true });
  return v;
}

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
function mount(v: HTMLVideoElement, keyboard = true) {
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
  const ref = { current: v };
  act(() => root.render(<><input data-testid="in" /><SkipControls videoRef={ref} keyboard={keyboard} /></>));
}
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});
const click = (label: string) =>
  act(() => { (host.querySelector(`[aria-label="${label}"]`) as HTMLElement).click(); });
const key = (init: KeyboardEventInit, target: EventTarget = document.body) =>
  act(() => { target.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init })); });

describe("SkipControls", () => {
  it.each([
    ["Back 10 seconds", 50, 40],
    ["Back 5 seconds", 50, 45],
    ["Back 2 seconds", 50, 48],
    ["Forward 2 seconds", 50, 52],
    ["Forward 5 seconds", 50, 55],
    ["Forward 10 seconds", 50, 60],
  ])("%s seeks by the right amount", (label, from, to) => {
    const v = makeVideo(from, 100, true);
    mount(v);
    click(label);
    expect(v.currentTime).toBe(to);
  });

  it("clamps at 0 and at duration", () => {
    const v = makeVideo(3, 100, true);
    mount(v);
    click("Back 10 seconds");
    expect(v.currentTime).toBe(0);
    v.currentTime = 97;
    click("Forward 10 seconds");
    expect(v.currentTime).toBe(100);
  });

  it.each([true, false])("does not change paused/playing state (paused=%s)", (paused) => {
    const v = makeVideo(20, 100, paused);
    let calls = 0;
    v.play = (() => { calls++; return Promise.resolve(); }) as any;
    v.pause = (() => { calls++; }) as any;
    mount(v);
    click("Forward 5 seconds");
    expect(v.currentTime).toBe(25);
    expect(v.paused).toBe(paused);
    expect(calls).toBe(0);
  });
  it("keyboard mapping: arrows 5s, shift 10s, comma/period 2s", () => {
    const v = makeVideo(50, 100, true);
    mount(v);
    key({ key: "ArrowRight" });
    expect(v.currentTime).toBe(55);
    key({ key: "ArrowLeft" });
    expect(v.currentTime).toBe(50);
    key({ key: "ArrowRight", shiftKey: true });
    expect(v.currentTime).toBe(60);
    key({ key: "ArrowLeft", shiftKey: true });
    expect(v.currentTime).toBe(50);
    key({ key: ".", code: "Period" });
    expect(v.currentTime).toBe(52);
    key({ key: ",", code: "Comma" });
    expect(v.currentTime).toBe(50);
  });

  it("ignores shortcuts while typing in an input, textarea, select or contenteditable", () => {
    const v = makeVideo(50, 100, true);
    mount(v);
    const els: HTMLElement[] = [
      document.createElement("input"),
      document.createElement("textarea"),
      document.createElement("select"),
      document.createElement("div"),
    ];
    els[3].setAttribute("contenteditable", "true");
    for (const el of els) {
      document.body.appendChild(el);
      key({ key: "ArrowRight" }, el);
      key({ key: ".", code: "Period" }, el);
      el.remove();
    }
    expect(v.currentTime).toBe(50);
  });

  it("ignores modified keys and does nothing when keyboard is off", () => {
    const v = makeVideo(50, 100, true);
    mount(v);
    key({ key: "ArrowRight", altKey: true });
    key({ key: "ArrowRight", ctrlKey: true });
    expect(v.currentTime).toBe(50);
    act(() => root.unmount());
    host.remove();
    mount(v, false);
    key({ key: "ArrowRight" });
    expect(v.currentTime).toBe(50);
  });
});

