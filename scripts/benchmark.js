const { performance } = require("node:perf_hooks");
const { parseIni } = require("../dist/ini/parser.js");
const { analyzeIni } = require("../dist/ini/analyzer.js");
const { defaultSettings } = require("../dist/settings.js");

const propertyCount = Number(process.argv[2] || 50000);
const lines = ["[benchmark]"];
for (let index = 0; index < propertyCount; index += 1) {
  lines.push(`key${index} = value${index}`);
}
const text = lines.join("\n");
const started = performance.now();
const parsed = parseIni(text, defaultSettings);
const diagnostics = analyzeIni(parsed, defaultSettings);
const elapsed = performance.now() - started;

console.log(JSON.stringify({
  bytes: Buffer.byteLength(text),
  properties: parsed.properties.length,
  diagnostics: diagnostics.length,
  elapsedMs: Math.round(elapsed * 100) / 100,
}));
