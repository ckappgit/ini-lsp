const test = require("node:test");
const assert = require("node:assert/strict");
const { parseIni } = require("../dist/ini/parser.js");
const { analyzeIni } = require("../dist/ini/analyzer.js");
const { defaultSettings } = require("../dist/settings.js");

function parse(text) {
  return parseIni(text, defaultSettings);
}

test("reports duplicates across repeated sections with the same effective scope", () => {
  const parsed = parse("root=0\n[one]\na=1\n[one]\na=2\nb=3\n[two]\na=4\n");
  const diagnostics = analyzeIni(parsed, defaultSettings);
  const duplicates = diagnostics.filter((item) => item.code === "duplicate-key");

  assert.equal(duplicates.length, 1);
  assert.equal(duplicates[0].severity, "warning");
  assert.match(duplicates[0].message, /section \[one\]/);
  assert.deepEqual(duplicates[0].range, parsed.properties[2].keyRange);
  assert.deepEqual(duplicates[0].relatedRange, parsed.properties[1].keyRange);
});

test("does not treat identical keys in different sections as duplicates", () => {
  const diagnostics = analyzeIni(parse("[one]\na=1\n[two]\na=2\n"), defaultSettings);
  assert.equal(diagnostics.filter((item) => item.code === "duplicate-key").length, 0);
});

test("supports disabling duplicate diagnostics", () => {
  const parsed = parse("[one]\na=1\na=2\n");
  const diagnostics = analyzeIni(parsed, {
    ...defaultSettings,
    duplicateKeySeverity: "ignore",
  });
  assert.equal(diagnostics.length, 0);
});

test("can reject global properties", () => {
  const parsed = parse("root=0\n[one]\na=1\n");
  const diagnostics = analyzeIni(parsed, {
    ...defaultSettings,
    allowGlobalProperties: false,
  });

  assert.equal(diagnostics.length, 1);
  assert.equal(diagnostics[0].code, "global-property");
  assert.deepEqual(diagnostics[0].range, parsed.globalProperties[0].keyRange);
});

test("retains parser diagnostics in analysis results", () => {
  const diagnostics = analyzeIni(parse("broken\n"), defaultSettings);
  assert.deepEqual(diagnostics.map((item) => item.code), ["missing-separator"]);
});
