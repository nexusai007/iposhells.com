import { readFileSync } from "node:fs";
import { join } from "node:path";

type ReportLine = { text?: string; columns?: string[]; columnWidths?: number[]; bold?: boolean; size?: number; url?: string; kind?: "title" | "subtitle" | "label" | "body" | "muted" | "metric" | "tableHeader" | "tableRow" };
type PositionedLine = ReportLine & { text: string; x: number; y: number; width: number; page: number; rowBackground?: "navy" | "white"; rowX?: number; rowY?: number; rowWidth?: number; rowHeight?: number; drawRowBackground?: boolean };

const PAGE = { width: 612, height: 792, left: 48, right: 48, top: 48, bottom: 48 };
const FONT = { body: 8.5, label: 10.5, title: 18, subtitle: 9, footer: 7 };
const LEADING = { body: 12, label: 14, title: 22, subtitle: 13, footer: 9 };

// Adobe Helvetica AFM widths in 1/1000 em for printable ASCII, indexed by charCode - 32.
const HELVETICA_WIDTHS = [
  278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,
  556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,
  1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,
  667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,
  333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,
  556,556,333,500,278,556,500,722,500,500,500,334,260,334,584
];
const HELVETICA_BOLD_WIDTHS = [
  278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,
  556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,
  975,722,722,722,722,667,611,778,778,333,556,722,611,889,722,778,
  667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,
  333,556,556,500,611,556,333,611,611,278,278,556,278,889,611,611,
  611,611,389,556,333,611,556,778,556,556,500,389,280,389,584
];

function ascii(value: unknown): string {
  const replacements: Record<string, string> = {
    "—": " - ", "–": "-", "‑": "-", "−": "-", "•": "* ",
    "→": "->", "←": "<-", "↑": "^", "↓": "v",
    "“": '"', "”": '"', "‘": "'", "’": "'",
    "…": " (continued) ", "·": " | ", "✓": "[PASS]", "✗": "[REVIEW]",
    "≥": ">=", "≤": "<=", "≠": "!=", "≈": "about ",
    "€": "EUR ", "£": "GBP ", "¥": "JPY ", "©": "(c)", "®": "(R)", "™": "(TM)"
  };
  return String(value ?? "")
    .replace(/[—–‑−•→←↑↓“”‘’…·✓✗≥≤≠≈€£¥©®™]/g, (character) => replacements[character] || " ")
    .normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E]/g, " [symbol] ")
    .replace(/\s+/g, " ").trim();
}

function escapePdf(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

function textWidth(text: string, size: number, bold = false): number {
  const widths = bold ? HELVETICA_BOLD_WIDTHS : HELVETICA_WIDTHS;
  let units = 0;
  for (const character of text) {
    const code = character.charCodeAt(0);
    units += code >= 32 && code <= 126 ? widths[code - 32] : 556;
  }
  return units * size / 1000;
}

function wrapMeasured(value: unknown, maxWidth: number, size: number, bold = false): string[] {
  const text = ascii(value);
  if (!text) return [""];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const original of words) {
    let word = original;
    if (textWidth(word, size, bold) > maxWidth) {
      const chunks: string[] = [];
      let chunk = "";
      for (const character of word) {
        if (chunk && textWidth(chunk + character, size, bold) > maxWidth) {
          chunks.push(chunk);
          chunk = character;
        } else chunk += character;
      }
      if (chunk) chunks.push(chunk);
      for (const piece of chunks) {
        if (line) { lines.push(line); line = ""; }
        lines.push(piece);
      }
      continue;
    }
    const candidate = line ? line + " " + word : word;
    if (line && textWidth(candidate, size, bold) > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}


type FontMetrics = { widths:number[]; bbox:number[]; ascent:number; descent:number };
function fontMetrics(font:Buffer):FontMetrics {
  const count=font.readUInt16BE(4), tables=new Map<string,number>();
  for(let i=0;i<count;i++){const p=12+i*16;tables.set(font.toString("ascii",p,p+4),font.readUInt32BE(p+8));}
  const at=(tag:string)=>{const n=tables.get(tag);if(n===undefined)throw new Error("Missing embedded font table "+tag);return n;};
  const head=at("head"),hhea=at("hhea"),hmtx=at("hmtx"),maxp=at("maxp"),cmap=at("cmap");
  const upem=font.readUInt16BE(head+18),nMetrics=font.readUInt16BE(hhea+34),glyphs=font.readUInt16BE(maxp+4);
  let f4=-1;const n=font.readUInt16BE(cmap+2);
  for(let i=0;i<n;i++){const p=cmap+4+i*8,plat=font.readUInt16BE(p),enc=font.readUInt16BE(p+2),off=cmap+font.readUInt32BE(p+4);if(font.readUInt16BE(off)===4&&plat===3&&(enc===1||enc===10)){f4=off;if(enc===10)break;}}
  if(f4<0)throw new Error("Embedded font has no WinAnsi cmap");
  const seg=font.readUInt16BE(f4+6)/2,end=f4+14,start=end+seg*2+2,delta=start+seg*2,range=delta+seg*2;
  const gid=(c:number)=>{for(let i=0;i<seg;i++){const a=font.readUInt16BE(start+i*2),b=font.readUInt16BE(end+i*2);if(c<a||c>b)continue;const d=font.readInt16BE(delta+i*2),r=font.readUInt16BE(range+i*2);if(!r)return(c+d)&65535;const g=font.readUInt16BE(range+i*2+r+(c-a)*2);return g?(g+d)&65535:0;}return 0;};
  const widths=Array.from({length:95},(_,i)=>{const g=Math.min(gid(i+32),glyphs-1),m=Math.min(g,nMetrics-1);return Math.round(font.readUInt16BE(hmtx+m*4)*1000/upem);});
  const scale=(v:number)=>Math.round(v*1000/upem);
  return {widths,bbox:[scale(font.readInt16BE(head+36)),scale(font.readInt16BE(head+38)),scale(font.readInt16BE(head+40)),scale(font.readInt16BE(head+42))],ascent:scale(font.readInt16BE(hhea+4)),descent:scale(font.readInt16BE(hhea+6))};
}
function joinBuffers(parts: readonly Buffer[]): Buffer {
  const output = Buffer.allocUnsafe(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) { part.copy(output, offset); offset += part.length; }
  return output;
}
function fontObjects(font:Buffer,name:string,descriptorId:number,fileId:number,m:FontMetrics):[string,string,Buffer]{
  const dictionary=`<< /Type /Font /Subtype /TrueType /BaseFont /${name} /FirstChar 32 /LastChar 126 /Widths [${m.widths.join(" ")}] /Encoding /WinAnsiEncoding /FontDescriptor ${descriptorId} 0 R >>`;
  const descriptor=`<< /Type /FontDescriptor /FontName /${name} /Flags 32 /FontBBox [${m.bbox.join(" ")}] /ItalicAngle 0 /Ascent ${m.ascent} /Descent ${m.descent} /CapHeight ${m.ascent} /StemV 80 /FontFile2 ${fileId} 0 R >>`;
  const stream=joinBuffers([Buffer.from(`<< /Length ${font.length} /Length1 ${font.length} >>\nstream\n`,"ascii"),font,Buffer.from("\nendstream","ascii")]);
  return [dictionary,descriptor,stream];
}
function imageStream(data:Buffer):Buffer{
 return joinBuffers([Buffer.from(`<< /Type /XObject /Subtype /Image /Width 420 /Height 280 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${data.length} >>\nstream\n`,"ascii"),data,Buffer.from("\nendstream","ascii")]);
}

function styleFor(line: ReportLine) {
  if (line.kind === "title") return { size: FONT.title, leading: LEADING.title, bold: true };
  if (line.kind === "subtitle") return { size: FONT.subtitle, leading: LEADING.subtitle, bold: false };
  if (line.kind === "label") return { size: line.size || FONT.label, leading: LEADING.label, bold: true };
  if (line.kind === "muted") return { size: line.size || FONT.footer, leading: LEADING.footer, bold: false };
  if (line.kind === "metric") return { size: 10, leading: 14, bold: true };
  if (line.kind === "tableHeader") return { size: 8.2, leading: 11, bold: true };
  if (line.kind === "tableRow") return { size: 8.1, leading: 11, bold: false };
  return { size: line.size || FONT.body, leading: LEADING.body, bold: Boolean(line.bold) };
}

export function generateExecutivePdf(args: {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; lines: Array<string | ReportLine>; pageBreakBefore?: boolean }>;
  reportId?: string;
}): Buffer {
  const pages: PositionedLine[][] = [[]];
  const pageBottom = PAGE.bottom + 28;
  let page = 0;
  let y = PAGE.height - PAGE.top - 18;
  const newPage = () => { page += 1; pages.push([]); y = PAGE.height - PAGE.top - 18; };
  let lastTableHeader: ReportLine | null = null;
  const place = (line: ReportLine, reserveAfter = 0, repeatHeader = true) => {
    const style = styleFor(line);
    const width = PAGE.width - PAGE.left - PAGE.right;
    if (line.columns?.length) {
      const columnWidths = line.columnWidths || line.columns.map(() => width / line.columns!.length);
      if (columnWidths.length !== line.columns.length || columnWidths.reduce((sum, item) => sum + item, 0) > width + 0.1) {
        throw new Error("Executive report table columns exceed the page content width.");
      }
      const cellLines = line.columns.map((value, index) => wrapMeasured(value, columnWidths[index] - 10, style.size, style.bold));
      const lineCount = Math.max(...cellLines.map((items) => items.length));
      const rowHeight = lineCount * style.leading + 8;
      if (line.kind === "tableHeader" && rowHeight > PAGE.height - PAGE.top - pageBottom) {
        throw new Error("Executive report table header exceeds the printable page height.");
      }
      if (line.kind === "tableHeader") lastTableHeader = line;
      let offset = 0;
      while (offset < lineCount) {
        let availableLines = Math.floor((y - pageBottom - 8) / style.leading);
        if (availableLines < 1) {
          newPage();
          if (repeatHeader && line.kind === "tableRow" && lastTableHeader) place(lastTableHeader, 0, false);
          availableLines = Math.floor((y - pageBottom - 8) / style.leading);
        }
        const chunkLines = Math.min(lineCount - offset, availableLines);
        if (chunkLines < 1) throw new Error("Executive report table row cannot fit within the printable page area.");
        const chunkHeight = chunkLines * style.leading + 8;
        const rowTop = y;
        const rowBottom = y - chunkHeight;
        let x = PAGE.left;
        for (let column = 0; column < cellLines.length; column += 1) {
          for (let index = offset; index < Math.min(offset + chunkLines, cellLines[column].length); index += 1) {
            pages[page].push({
              ...line,
              text: cellLines[column][index],
              x: x + 5,
              y: rowTop - 6 - (index - offset) * style.leading,
              width: columnWidths[column] - 10,
              page,
              rowBackground: line.kind === "tableHeader" ? "navy" : "white",
              rowX: PAGE.left,
              rowY: rowBottom,
              rowWidth: width,
              rowHeight: chunkHeight,
              drawRowBackground: column === 0 && index === offset
            });
          }
          x += columnWidths[column];
        }
        y = rowBottom - (page > 0 ? 10 : 2); // Give appendix/action pages clear table separation without pushing the first-page brief past its one-page limit.
        offset += chunkLines;
        if (offset < lineCount) {
          newPage();
          if (repeatHeader && line.kind === "tableRow" && lastTableHeader) place(lastTableHeader, 0, false);
        }
      }
      return;
    }
    const wrapped = wrapMeasured(line.text, width, style.size, style.bold);
    if (reserveAfter && y - LEADING.label - reserveAfter < pageBottom) newPage();
    for (const text of wrapped) {
      if (y - style.leading < pageBottom) newPage();
      pages[page].push({ ...line, text, x: PAGE.left, y, width, page });
      y -= style.leading;
    }
  };

  place({ text: ascii(args.title), kind: "title" }, 4);
  place({ text: ascii(args.subtitle), kind: "subtitle" }, 4);
  place({ text: "CONFIDENTIAL - CUSTOMER WORKSPACE", kind: "muted" }, 14);
  // Keep the first section heading visually distinct from the confidentiality line.
  y -= 8;

  for (const section of args.sections) {
    if (section.pageBreakBefore && pages[page].length) newPage();
    const sectionStartPage = page;
    // Keep section heading with at least its first content line.
    if (y - LEADING.label - LEADING.body < pageBottom) newPage();
    place({ text: ascii(section.heading), kind: "label" }, LEADING.body);
    for (const line of section.lines) {
      if (typeof line === "string") {
        const isSubheading = line.length < 90 && line === line.toUpperCase() && /[A-Z]/.test(line);
        place({ text: line, kind: isSubheading ? "label" : "body" }, isSubheading ? LEADING.body + 8 : 0);
      } else {
        place({ ...line, ...(line.columns ? {} : { text: line.text || "" }), kind: line.kind || "body" }, line.kind === "label" ? LEADING.body + 8 : 0);
      }
    }
    if ((section.heading.startsWith("Page 1") || section.heading.startsWith("Page 2")) && page !== sectionStartPage) {
      throw new Error(`${section.heading} exceeds its single-page executive layout. Reflow the content; do not shrink the report font.`);
    }
    y -= 5;
  }

  // No empty pages and no positioned text outside the safe content box.
  const nonEmptyPages = pages.filter((items) => items.length > 0);
  if (!nonEmptyPages.length) throw new Error("Executive report has no printable content.");
  for (const [pageIndex, items] of nonEmptyPages.entries()) {
    for (const item of items) {
      if (item.x < PAGE.left || item.x + item.width > PAGE.width - PAGE.right || item.y > PAGE.height - PAGE.top || item.y < pageBottom) {
        throw new Error(`Executive report layout overflow on page ${pageIndex + 1}.`);
      }
    }
  }

  const objects: Array<string | Buffer> = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  const regular=readFileSync(join(process.cwd(),"public/fonts/Lato-Regular.ttf"));
  const bold=readFileSync(join(process.cwd(),"public/fonts/Lato-Bold.ttf"));
  const [fd1,desc1,stream1]=fontObjects(regular,"Lato-Regular",5,6,fontMetrics(regular));
  const [fd2,desc2,stream2]=fontObjects(bold,"Lato-Bold",7,8,fontMetrics(bold));
  objects[3]=fd1; objects[4]=fd2; objects[5]=desc1; objects[6]=stream1; objects[7]=desc2; objects[8]=stream2;
  objects[9]=imageStream(readFileSync(join(process.cwd(),"public/runaudit-logo.pdf.jpg")));
  const pageIds: number[] = [];
  let nextId = 10;
  for (const pageLines of nonEmptyPages) {
    const pageId = nextId++, contentId = nextId++;
    pageIds.push(pageId);
    const commands = [
      "q",
      "0.94 0.95 0.96 rg",
      `48 758 ${PAGE.width - 96} 1 re f`,
      "Q", "q", "72 0 0 48 492 710 cm", "/Logo Do", "Q",
      "BT",
      "/F2 8 Tf",
      "0.10 0.16 0.22 rg",
      "1 0 0 1 48 766 Tm",
      "(RUN AUDIT 6.0 | CUSTOMER VALUE AND OPERATIONAL IMPROVEMENT) Tj",
      "ET"
    ];
    for (const line of pageLines) {
      if (!line.drawRowBackground || line.rowX === undefined || line.rowY === undefined || line.rowWidth === undefined || line.rowHeight === undefined) continue;
      commands.push("q");
      if (line.rowBackground === "navy") commands.push("0.10 0.16 0.22 rg");
      else commands.push("0.97 0.98 0.99 rg");
      commands.push(`${line.rowX} ${line.rowY} ${line.rowWidth} ${line.rowHeight} re f`);
      commands.push("Q");
      commands.push("q", "0.88 0.90 0.93 RG", "0.5 w", `${line.rowX} ${line.rowY} m ${line.rowX + line.rowWidth} ${line.rowY} l S`, "Q");
    }
    commands.push("BT");
    for (const line of pageLines) {
      const style = styleFor(line);
      const font = style.bold ? "F2" : "F1";
      commands.push(`/${font} ${style.size} Tf`);
      if (line.url) commands.push("0.05 0.25 0.58 rg");
      else if (line.kind === "tableHeader") commands.push("1 1 1 rg");
      else if (line.kind === "title") commands.push("0.10 0.16 0.22 rg");
      else if (line.kind === "label" || line.kind === "metric") commands.push("0.48 0.34 0.12 rg");
      else if (line.kind === "muted") commands.push("0.38 0.43 0.49 rg");
      else commands.push("0.12 0.16 0.20 rg");
      commands.push(`1 0 0 1 ${line.x} ${line.y} Tm`);
      commands.push(`(${escapePdf(line.text)}) Tj`);
    }
    commands.push("ET");
    const reportRef = args.reportId ? ascii(args.reportId).slice(0, 8) : "draft";
    commands.push(
      "BT", "/F1 7 Tf", "0.38 0.43 0.49 rg",
      `1 0 0 1 48 24 Tm`,
      `(CONFIDENTIAL | RunAudit report ${escapePdf(reportRef)}) Tj`,
      `1 0 0 1 ${PAGE.width - PAGE.right - 82} 24 Tm`,
      `(Page ${pageIds.length} of ${nonEmptyPages.length}) Tj`,
      "ET"
    );
    const stream = commands.join("\n");
    const linkedLines = pageLines.filter((line) => line.url);
    const annotationIds: number[] = [];
    for (const line of linkedLines) {
      let target: URL;
      try { target = new URL(line.url!); } catch { throw new Error("PDF action link must be an absolute URL."); }
      if (target.protocol !== "https:") throw new Error("PDF action links must use HTTPS.");
      if (["token", "access_token", "refresh_token", "code", "secret", "key", "session"].some((key) => target.searchParams.has(key))) {
        throw new Error("PDF action links must not contain credentials or session tokens.");
      }
      const annotationId = nextId++;
      annotationIds.push(annotationId);
      const style = styleFor(line);
      const linkWidth = Math.min(textWidth(line.text, style.size, style.bold), line.width);
      objects[annotationId] = `<< /Type /Annot /Subtype /Link /Rect [${line.x} ${line.y - 2} ${line.x + linkWidth} ${line.y + style.size + 2}] /Border [0 0 0] /A << /S /URI /URI (${escapePdf(target.toString())}) >> >>`;
    }
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /XObject << /Logo 9 0 R >> >> /Contents ${contentId} 0 R${annotationIds.length ? ` /Annots [${annotationIds.map((id) => `${id} 0 R`).join(" ")}]` : ""} >>`;
    objects[contentId] = `<< /Length ${Buffer.byteLength(stream, "ascii")} >>\nstream\n${stream}\nendstream`;
  }
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;
  const parts:Buffer[]=[Buffer.from("%PDF-1.4\n","ascii")],offsets=[0];
  let position=parts[0].length;
  for(let id=1;id<objects.length;id++){
    const object=objects[id];if(!object)throw new Error("Missing PDF object "+id);
    offsets[id]=position;
    const head=Buffer.from(`${id} 0 obj\n`,"ascii");
    const body=typeof object==="string"?Buffer.from(object,"ascii"):object;
    const tail=Buffer.from("\nendobj\n","ascii");
    parts.push(head,body,tail);position+=head.length+body.length+tail.length;
  }
  const xrefOffset=position;
  let xref=`xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for(let id=1;id<objects.length;id++)xref+=`${String(offsets[id]).padStart(10,"0")} 00000 n \n`;
  xref+=`trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  parts.push(Buffer.from(xref,"ascii"));
  return joinBuffers(parts);
}
