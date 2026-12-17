const test = require("node:test");
const assert = require("node:assert/strict");
const { parseIni } = require("../dist/ini/parser.js");
const { analyzeIni } = require("../dist/ini/analyzer.js");
const { defaultSettings } = require("../dist/settings.js");

function assertRange(range, length) {
  assert.ok(Number.isInteger(range.start));
  assert.ok(Number.isInteger(range.end));
  assert.ok(range.start >= 0);
  assert.ok(range.end >= range.start);
  assert.ok(range.end <= length);
}

test("parser and analyzer tolerate deterministic random input", () => {
  const alphabet = ["[", "]", "=", ":", ";", "#", " ", "\t", "\r", "\n", "a", "0", "\u{1F600}"];
  let state = 0x12345678;
  const random = () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };

  for (let sample = 0; sample < 400; sample += 1) {
    const length = Math.floor(random() * 300);
    let text = "";
    for (let index = 0; index < length; index += 1) {
      text += alphabet[Math.floor(random() * alphabet.length)];
    }
    const parsed = parseIni(text, {
      allowColonSeparator: sample % 2 === 0,
      allowInlineComments: sample % 3 === 0,
    });
    const diagnostics = analyzeIni(parsed, defaultSettings);

    for (const section of parsed.sections) {
      assertRange(section.range, text.length);
      assertRange(section.nameRange, text.length);
    }
    for (const property of parsed.properties) {
      assertRange(property.range, text.length);
      assertRange(property.keyRange, text.length);
      assertRange(property.separatorRange, text.length);
      assertRange(property.valueRange, text.length);
    }
    for (const comment of parsed.comments) {
      assertRange(comment.contentRange, text.length);
    }
    for (const diagnostic of diagnostics) {
      assertRange(diagnostic.range, text.length);
    }
  }
});

test("large documents retain all sections, properties, and diagnostics", () => {
  const lines = ["[large]"];
  for (let index = 0; index < 10000; index += 1) {
    lines.push(`key${index} = value${index}`);
  }
  const parsed = parseIni(lines.join("\n"), defaultSettings);
  const diagnostics = analyzeIni(parsed, defaultSettings);

  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.properties.length, 10000);
  assert.equal(diagnostics.length, 0);
});
