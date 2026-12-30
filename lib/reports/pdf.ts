type ReportLine = { text: string; bold?: boolean; size?: number };

function ascii(value: unknown): string {
  const replacements: Record<string, string> = {
    "—": " - ", "–": "-", "‑": "-", "−": "-", "•": "* ",
    "→": "->", "←": "<-", "↑": "^", "↓": "v",
    "“": '"', "”": '"', "‘": "'", "’": "'",
    "…": "...", "·": " | ", "✓": "PASS", "✗": "REVIEW",
    "≥": ">=", "≤": "<=", "≠": "!=", "≈": "about ",
  };
  return String(value ?? "").replace(/[\r\n\t]+/g, " ").replace(/[—–‑−•→←↑↓“”‘’…·✓✗≥≤≠≈]/g, (character) => replacements[character] || "")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E]/g, "?");
}
function escapePdf(value: string): string {
  return ascii(value).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}
function wrap(value: unknown, width = 88): string[] {
  const words = ascii(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const original of words) {
    const pieces = original.length > width ? original.match(new RegExp(".{1," + width + "}", "g")) || [original] : [original];
    for (const word of pieces) {
      if (line && line.length + word.length + 1 > width) { lines.push(line); line = word; }
      else line = line ? line + " " + word : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export function generateExecutivePdf(args: {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; lines: string[]; pageBreakBefore?: boolean }>;
}): Buffer {
  const reportLines: ReportLine[] = [
    { text: args.title, bold: true, size: 18 },
    { text: args.subtitle, size: 10 },
    { text: "CONFIDENTIAL - CUSTOMER WORKSPACE", size: 8 },
    { text: "" }
  ];
  for (const section of args.sections) {
    reportLines.push({ text: section.heading.toUpperCase(), bold: true, size: 12 });
    for (const line of section.lines) for (const wrapped of wrap(line)) reportLines.push({ text: wrapped });
    reportLines.push({ text: "" });
  }
  const pages: ReportLine[][] = [[]];
  for (const section of args.sections) {
    if (section.pageBreakBefore && pages[pages.length - 1].length) pages.push([]);
    const page = pages[pages.length - 1];
    page.push({ text: section.heading.toUpperCase(), bold: true, size: 12 });
    for (const line of section.lines) for (const wrapped of wrap(line)) page.push({ text: wrapped });
    page.push({ text: "" });
  }
  for (const page of pages) {
    if (page.length > 48) throw new Error("Executive report page content exceeds the controlled layout limit.");
  }
  if (!pages.length) pages.push([{ text: "RunAudit Executive Report", bold: true }]);
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  const pageIds: number[] = [];
  let nextId = 5;
  for (const pageLines of pages) {
    const pageId = nextId++, contentId = nextId++;
    pageIds.push(pageId);
    const commands = ["BT", "/F1 10 Tf", "48 748 Td", "14 TL"];
    for (const line of pageLines) {
      commands.push(`/${line.bold ? "F2" : "F1"} ${line.size || 9} Tf`);
      commands.push(`(${escapePdf(line.text)}) Tj`);
      commands.push("T*");
    }
    commands.push("ET");
    const stream = commands.join("\n");
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
    objects[contentId] = `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`;
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  let output = "%PDF-1.4\n";
  const offsets = [0];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(output, "ascii");
    output += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(output, "ascii");
  output += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) output += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  output += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(output, "ascii");
}
