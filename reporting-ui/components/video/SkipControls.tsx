"use client";

import React, { useEffect } from "react";

export const SKIP_STEPS = [-10, -5, -2, 2, 5, 10] as const;

/** Keyboard mapping: ArrowLeft/Right = 5s, Shift+Arrow = 10s, "," / "." = 2s. */
export const SKIP_HINT =
  "Shortcuts: \u2190 / \u2192 = 5s, Shift + \u2190 / \u2192 = 10s, , / . = 2s";

/** Move the video by `delta` seconds, clamped to [0, duration]. Setting
 *  currentTime is what the scrub bar does, so seeking/seeked/timeupdate fire
 *  the same way and the paused/playing state is untouched. */
export function skipVideo(video: HTMLVideoElement | null, delta: number) {
  if (!video) return;
  const duration = Number.isFinite(video.duration) ? video.duration : Infinity;
  video.currentTime = Math.min(Math.max(0, video.currentTime + delta), duration);
}

function isTypingTarget(t: EventTarget | null) {
  if (!(t instanceof HTMLElement)) return false;
  const tag = t.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    t.isContentEditable ||
    t.getAttribute("contenteditable") === "true"
  );
}

export function SkipControls({
  videoRef,
  keyboard = false,
  className = "",
}: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  /** Enable keyboard shortcuts. Only one SkipControls per screen should. */
  keyboard?: boolean;
  className?: string;
}) {
  useEffect(() => {
    if (!keyboard) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target)) return;
      let step = 0;
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        step = e.shiftKey ? 10 : 5;
        if (e.key === "ArrowLeft") step = -step;
      } else if (!e.shiftKey && e.code === "Comma") step = -2;
      else if (!e.shiftKey && e.code === "Period") step = 2;
      if (!step || !videoRef.current) return;
      // Also stops the native player doing its own 5s arrow-key seek.
      e.preventDefault();
      skipVideo(videoRef.current, step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [keyboard, videoRef]);

  return (
    <div
      className={`flex flex-wrap items-center gap-1 ${className}`}
      title={keyboard ? SKIP_HINT : undefined}
      data-testid="skip-controls"
    >
      {SKIP_STEPS.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => skipVideo(videoRef.current, s)}
          aria-label={`${s < 0 ? "Back" : "Forward"} ${Math.abs(s)} seconds`}
          className="rounded border border-slate-600 bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-slate-200 hover:bg-slate-700"
        >
          {s > 0 ? "+" : "\u2212"}
          {Math.abs(s)}s
        </button>
      ))}
      {keyboard && (
        <span className="ml-1 hidden text-[10px] text-slate-500 sm:inline">
          {"\u2190/\u2192 5s \u00b7 Shift 10s \u00b7 , . 2s"}
        </span>
      )}
    </div>
  );
}

/** A native <video controls> with SkipControls underneath, for pages that
 *  don't need the ref (chat/message attachments). No keyboard shortcuts. */
export function VideoWithSkip({
  src,
  className = "",
}: {
  src: string;
  className?: string;
}) {
  const ref = React.useRef<HTMLVideoElement | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <video ref={ref} src={src} controls className={className} />
      <SkipControls videoRef={ref} />
    </div>
  );
}

export default SkipControls;
