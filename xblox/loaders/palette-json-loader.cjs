const fs = require("fs");

function isUtf16Le(buffer) {
  if (buffer.length < 2) return false;
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return true;
  // Editors sometimes drop the BOM; JSON then starts `{ \0` / `[ \0`.
  return buffer.length >= 4 && buffer[1] === 0x00 && buffer[3] === 0x00;
}

/** palette.json is UTF-16 LE on disk; emit ESM default export for rspack. */
module.exports = function paletteJsonLoader() {
  const buffer = fs.readFileSync(this.resourcePath);
  const text = isUtf16Le(buffer)
    ? (buffer[0] === 0xff && buffer[1] === 0xfe
        ? buffer.subarray(2).toString("utf16le")
        : buffer.toString("utf16le"))
    : buffer.toString("utf8");
  const json = text.replace(/^\uFEFF/, "");
  JSON.parse(json);
  return `export default ${json};`;
};
