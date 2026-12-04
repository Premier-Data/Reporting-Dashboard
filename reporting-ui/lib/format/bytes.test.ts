import { describe, expect, it } from "vitest";
import { etaSeconds, formatFileSize, speedToBytesPerSec } from "./bytes";

describe("formatFileSize (decimal)", () => {
  it("formats GB", () => {
    expect(formatFileSize(1e9)).toBe("1.00 GB");
    expect(formatFileSize(1.5e9)).toBe("1.50 GB");
    expect(formatFileSize(1024 ** 3)).toBe("1.07 GB");
    expect(formatFileSize(5.5 * 1024 ** 3)).toBe("5.91 GB");
  });
  it("formats MB", () => {
    expect(formatFileSize(5e6)).toBe("5 MB");
    expect(formatFileSize(300 * 1024 ** 2)).toBe("315 MB");
  });
  it("pins the existing rounding quirk just under 1 GB", () => {
    expect(formatFileSize(999_999_999)).toBe("1000 MB");
  });
});

describe("agent speed (MiB/s) to bytes", () => {
  it("stays binary", () => {
    expect(speedToBytesPerSec(16)).toBe(16 * 1048576);
  });
  it("ETA is consistent with size and speed", () => {
    // 1 GiB at 16 MiB/s => 64 s regardless of how sizes are labelled
    expect(etaSeconds(1024 ** 3, 16)).toBe(64);
    expect(etaSeconds(100, 0)).toBe(0);
  });
});
