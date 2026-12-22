/** Quotes values and defuses spreadsheet formulas in user-supplied text. */
export const toCsv = (rows: (string | number | null | undefined)[][]) =>
  "\uFEFF" + rows.map((r) => r.map((v) => { let s = String(v ?? ""); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`; return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\r\n");
