import { describe, expect, it } from "vitest";
import type { FolderRow } from "../../../playhq-worker/src/r2Report";
import { buildVisibleRows, formatBytes } from "./folderTree";
import { r2StorageCsv } from "../exports/r2StorageExcel";

const GB = 1000 ** 3;
const folders: FolderRow[] = [
    { prefix: "AFL/", files: 10, bytes: 8 * GB },
    { prefix: "AFL/2024/", files: 3, bytes: 2 * GB },
    { prefix: "AFL/2025/", files: 7, bytes: 6 * GB },
    { prefix: "NPL/", files: 4, bytes: 9 * GB },
    { prefix: "NPL/Final/", files: 1, bytes: 1 * GB },
];

describe("buildVisibleRows", () => {
    it("shows collapsed top-level folders largest first", () => {
        const rows = buildVisibleRows(folders, new Set(), "");
        expect(rows.map((r) => r.prefix)).toEqual(["NPL/", "AFL/"]);
        expect(rows[0]).toMatchObject({ name: "NPL", depth: 0, hasChildren: true, pctOfParent: null });
    });

    it("nests expanded children sorted largest first", () => {
        const rows = buildVisibleRows(folders, new Set(["AFL/"]), "");
        expect(rows.map((r) => r.prefix)).toEqual(["NPL/", "AFL/", "AFL/2025/", "AFL/2024/"]);
        expect(rows[2]).toMatchObject({ name: "2025", depth: 1, hasChildren: false });
        expect(rows[2].pctOfParent).toBeCloseTo(75);
    });

    it("search keeps matches and their ancestors, opened", () => {
        const rows = buildVisibleRows(folders, new Set(), "2025");
        expect(rows.map((r) => r.prefix)).toEqual(["AFL/", "AFL/2025/"]);
        expect(buildVisibleRows(folders, new Set(), "final").map((r) => r.prefix)).toEqual(["NPL/", "NPL/Final/"]);
    });

    it("returns nothing when the search matches nothing", () => {
        expect(buildVisibleRows(folders, new Set(), "zzz")).toEqual([]);
    });
});

describe("formatBytes (decimal units, matches Cloudflare)", () => {
    it("uses GB below 1 TB and TB from 1 TB", () => {
        expect(formatBytes(0)).toBe("0.00 GB");
        expect(formatBytes(1.5 * GB)).toBe("1.50 GB");
        expect(formatBytes(1e12 - 1)).toBe("1000.00 GB");
        expect(formatBytes(1e12)).toBe("1.00 TB");
        expect(formatBytes(2.5e12)).toBe("2.50 TB");
    });
    it("keeps 1e12 - 1 bytes in GB, below 1 TB", () => {
        expect(formatBytes(1e12 - 1).endsWith(" GB")).toBe(true);
    });
    it("shows the bucket that Cloudflare reports as 105.89 TB (96.30 binary TB) as 105.88 TB", () => {
        expect(formatBytes(96.3 * 1024 ** 4)).toBe("105.88 TB");
    });
});
describe("r2StorageCsv", () => {
    it("quotes folder names containing commas and quotes", () => {
        const csv = r2StorageCsv({
            bucket: "video",
            scannedAt: "2025-01-01T00:00:00.000Z",
            totalFiles: 2,
            totalBytes: 3,
            folders: [{ prefix: 'a,"b"/', files: 2, bytes: 3 }],
        });
        const lines = csv.split("\r\n");
        expect(lines[0]).toBe("Folder,Files,Size_GB,Size_TB,Size_Bytes");
        expect(lines[1]).toBe('"a,""b""/",2,0,0,3');
    });
    it("uses the same decimal conversion as formatBytes for GB and TB values", () => {
        const bytes = 96.3 * 1024 ** 4;
        const csv = r2StorageCsv({
            bucket: "video",
            scannedAt: "2025-01-01T00:00:00.000Z",
            totalFiles: 1,
            totalBytes: bytes,
            folders: [{ prefix: "a/", files: 1, bytes }],
        });
        const lines = csv.split("\r\n");
        const expected = `1,${Math.round((bytes / 1e9) * 100) / 100},${Math.round((bytes / 1e12) * 1000) / 1000},${bytes}`;
        expect(lines[1]).toBe(`a/,${expected}`);
        expect(lines[2]).toBe(`TOTAL (bucket),${expected}`);
        expect(lines[1]).toBe("a/,1,105882.97,105.883,105882969754828.8");
        expect(formatBytes(bytes)).toBe("105.88 TB");
    });
});
