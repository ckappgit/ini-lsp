const test = require("node:test");
const assert = require("node:assert/strict");
const { parseIni } = require("../dist/ini/parser.js");

const options = {
  allowColonSeparator: true,
  allowInlineComments: false,
};

test("parses global properties, sections, separators, and comments", () => {
  const parsed = parseIni(
    "; global comment\nglobal = yes\n\n[server]\nhost = localhost\nport: 8080\n# comment\n",
    options,
  );

  assert.equal(parsed.issues.length, 0);
  assert.equal(parsed.sections.length, 1);
  assert.equal(parsed.globalProperties.length, 1);
  assert.equal(parsed.properties.length, 3);
  assert.equal(parsed.comments.length, 2);
  assert.equal(parsed.sections[0].name, "server");
  assert.deepEqual(
    parsed.sections[0].properties.map((property) => [property.key, property.value]),
    [
      ["host", "localhost"],
      ["port", "8080"],
    ],
  );
  assert.equal(parsed.properties[0].rawValue, " yes");
});

test("keeps comment markers in values by default", () => {
  const parsed = parseIni("name = value # retained\nurl = https://example.test/#anchor\n", options);

  assert.equal(parsed.properties[0].value, "value # retained");
  assert.equal(parsed.properties[1].value, "https://example.test/#anchor");
  assert.equal(parsed.comments.length, 0);

  const spaced = parseIni("key = value   \n", options).properties[0];
  assert.equal(spaced.value, "value");
  assert.equal(spaced.rawValue, " value   ");
});

test("supports opt-in inline comments without treating every marker as a comment", () => {
  const parsed = parseIni("name = value # comment\nurl = https://example.test/#anchor\n", {
    ...options,
    allowInlineComments: true,
  });

  assert.equal(parsed.properties[0].value, "value");
  assert.equal(parsed.properties[0].rawValue, " value ");
  assert.equal(parsed.properties[1].value, "https://example.test/#anchor");
});

test("recovers from malformed lines and reports precise issue types", () => {
  const parsed = parseIni(
    "[broken]\n= no key\nmissing\n[open\nkey=value\n[ok] trailing\nvalid=yes\n",
    options,
  );

  assert.deepEqual(
    parsed.issues.map((item) => item.code),
    ["empty-key", "missing-separator", "unterminated-section", "unexpected-trailing-content"],
  );
  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.sections[1].name, "ok");
  assert.equal(parsed.properties.at(-1).key, "valid");
});

test("handles BOM, CRLF, empty sections, and Unicode values", () => {
  const parsed = parseIni("\uFEFF[]\r\n[server]\r\nname = \u{1F600}\r\n", options);

  assert.equal(parsed.sections.length, 2);
  assert.equal(parsed.sections[0].name, "");
  assert.equal(parsed.sections[1].name, "server");
  assert.equal(parsed.properties[0].value, "\u{1F600}");
  assert.deepEqual(parsed.issues.map((item) => item.code), ["empty-section-name"]);

  const whitespaceOnly = parseIni("[   ]\n", options);
  assert.deepEqual(whitespaceOnly.sections[0].nameRange, { start: 4, end: 4 });
});

test("can disable colon separators", () => {
  const parsed = parseIni("key: value\nkey=value\n", {
    ...options,
    allowColonSeparator: false,
  });

  assert.equal(parsed.properties.length, 1);
  assert.equal(parsed.properties[0].value, "value");
  assert.deepEqual(parsed.issues.map((item) => item.code), ["missing-separator"]);
});

test("accepts empty input and files without a final newline", () => {
  assert.equal(parseIni("", options).properties.length, 0);
  const parsed = parseIni("key = value", options);
  assert.equal(parsed.properties.length, 1);
  assert.equal(parsed.properties[0].range.end, 11);
});
