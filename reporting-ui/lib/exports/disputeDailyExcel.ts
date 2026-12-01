// Excel export of the Disputes > Daily table (one sheet). exceljs is loaded on
// demand and the download is client-side only (static export friendly).
import type { DailyTable } from "@/lib/disputes/dailyBreakdown";
import { XLSX_MIME } from "@/lib/exports/trainingPlanExcel";

/** "yyyy-mm-dd" -> "dd/mm/yyyy" */
function dmy(ymd: string): string {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/** Header + body rows (people then the totals row) as plain cell values. */
export function dailySheetRows(table: DailyTable, roleLabel: (r: string | null) => string): (string | number)[][] {
  return [
    ["Person", "Role", ...table.days.map(dmy), "Total"],
    ...table.rows.map((r) => [
      r.person,
      roleLabel(r.role),
      ...table.days.map((d) => r.byDay[d] ?? 0),
      r.total,
    ]),
    ["Total", "", ...table.days.map((d) => table.totals.byDay[d] ?? 0), table.totals.total],
  ];
}

export async function downloadDisputeDailyExcel(
  table: DailyTable,
  measureLabel: string,
  fileLabel: string,
  roleLabel: (r: string | null) => string
): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(`Disputes ${measureLabel}`.slice(0, 31));
  const data = dailySheetRows(table, roleLabel);
  data.forEach((r) => ws.addRow(r));
  ws.columns = data[0].map((_, i) => ({ width: i === 0 ? 24 : i === 1 ? 14 : 12 }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(data.length).font = { bold: true };
  ws.views = [{ state: "frozen", xSplit: 2, ySplit: 1 }];
  const buffer = (await wb.xlsx.writeBuffer()) as ArrayBuffer;
  const blob = new Blob([buffer], { type: XLSX_MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `Disputes ${measureLabel} - ${fileLabel}.xlsx`.replace(/[<>:"/\\|?*]+/g, "_");
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
