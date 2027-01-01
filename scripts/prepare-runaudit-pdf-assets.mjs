import sharp from "sharp";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const source = join(root, "public", "runaudit-logo.webp");
const target = join(root, "public", "runaudit-logo.pdf.jpg");
const input = await readFile(source);
await mkdir(join(root, "public"), { recursive: true });
await sharp(input)
  .resize({ width: 420, height: 280, fit: "fill" })
  .flatten({ background: "#07111f" })
  .jpeg({ quality: 84, chromaSubsampling: "4:4:4", mozjpeg: true })
  .toFile(target);
const metadata = await sharp(target).metadata();
if (metadata.format !== "jpeg" || metadata.width !== 420 || metadata.height !== 280) {
  throw new Error("RunAudit PDF logo conversion did not produce the expected 420x280 JPEG asset.");
}
