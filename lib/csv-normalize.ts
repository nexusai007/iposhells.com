import { parse } from "csv-parse/sync";

function encodeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

export function normalizeCsvWhitespace(content: string): {
  csv: string;
  rowCount: number;
  columnCount: number;
  transformations: string[];
} {
  const records = parse(content, {
    columns: true,
    skip_empty_lines: true,
    bom: true,
    trim: true,
    relax_column_count: false,
    max_record_size: 100000
  }) as Record<string, string>[];

  if (!records.length) throw new Error("The CSV file contains a header but no data rows.");
  if (records.length > 50000) throw new Error("This CSV exceeds the 50,000-row normalization limit.");
  const columns = Object.keys(records[0] || {}).map((column) => column.trim()).filter(Boolean);
  if (!columns.length) throw new Error("The CSV must contain named columns.");
  if (columns.length > 250) throw new Error("This CSV exceeds the 250-column normalization limit.");

  const lines = [
    columns.map(encodeCsvCell).join(","),
    ...records.map((record) => columns.map((column) => encodeCsvCell(String(record[column] ?? ""))).join(","))
  ];
  return {
    csv: lines.join("\r\n") + "\r\n",
    rowCount: records.length,
    columnCount: columns.length,
    transformations: ["trim leading and trailing whitespace from headers and cell values", "normalize CSV quoting and line endings"]
  };
}
