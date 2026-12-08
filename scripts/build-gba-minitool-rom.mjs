import fs from "node:fs";
import path from "node:path";

const [inputPath, outputDirectory] = process.argv.slice(2);
if (!inputPath || !outputDirectory) {
  throw new Error("Usage: node build-gba-minitool-rom.mjs <input.gba> <output-directory>");
}

const rom = fs.readFileSync(inputPath);
const binaryChunkSize = 512 * 1024;
fs.mkdirSync(outputDirectory, { recursive: true });
const chunks = [];
for (let offset = 0; offset < rom.length; offset += binaryChunkSize) {
  chunks.push(rom.subarray(offset, offset + binaryChunkSize).toString("base64"));
}

chunks.forEach((chunk, index) => {
  const name = String(index).padStart(2, "0") + ".js";
  const prefix = index === 0
    ? "window.GBA_ROM_LENGTH = " + rom.length + ";\nwindow.GBA_ROM_CHUNKS = [];\n"
    : "";
  fs.writeFileSync(
    path.join(outputDirectory, name),
    prefix + "window.GBA_ROM_CHUNKS.push(" + JSON.stringify(chunk) + ");\n",
  );
});
