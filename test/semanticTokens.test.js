const test = require("node:test");
const assert = require("node:assert/strict");
const { TextDocument } = require("vscode-languageserver-textdocument");
const { parseIni } = require("../dist/ini/parser.js");
const { defaultSettings } = require("../dist/settings.js");
const { getSemanticTokens, semanticTokensLegend } = require("../dist/features/semanticTokens.js");

function decode(data) {
  const tokens = [];
  let line = 0;
  let character = 0;
  for (let index = 0; index < data.length; index += 5) {
    line += data[index];
    character = data[index] === 0 ? character + data[index + 1] : data[index + 1];
    tokens.push({
      line,
      character,
      length: data[index + 2],
      type: semanticTokensLegend.tokenTypes[data[index + 3]],
      modifiers: data[index + 4],
    });
  }
  return tokens;
}

function create(text, settings = defaultSettings) {
  const document = TextDocument.create("file:///tokens.ini", "ini", 1, text);
  return { document, parsed: parseIni(text, settings) };
}

test("semantic tokens cover sections, properties, values, separators, and comments", () => {
  const { document, parsed } = create("[server] # heading\nkey = value # note\n; full\n", {
    ...defaultSettings,
    allowInlineComments: true,
  });
  const tokens = decode(getSemanticTokens(document, parsed).data);

  assert.equal(tokens.length, 7);
  assert.deepEqual(tokens[0], {
    line: 0,
    character: 1,
    length: 6,
    type: "namespace",
    modifiers: 1,
  });
  assert.ok(tokens.some((token) => token.type === "property" && token.length === 3));
  assert.ok(tokens.some((token) => token.type === "operator" && token.length === 1));
  assert.ok(tokens.some((token) => token.type === "string" && token.length === 5));
  assert.equal(tokens.filter((token) => token.type === "comment").length, 3);
});

test("semantic tokens respect disabled inline comments", () => {
  const { document, parsed } = create("key=value # retained\n");
  const tokens = decode(getSemanticTokens(document, parsed).data);

  assert.equal(tokens.filter((token) => token.type === "comment").length, 0);
  assert.ok(tokens.some((token) => token.type === "string" && token.length === 16));
});

test("semantic token lengths use UTF-16 code units", () => {
  const { document, parsed } = create("a\u{1F600}b = value\n");
  const tokens = decode(getSemanticTokens(document, parsed).data);
  const key = tokens.find((token) => token.type === "property");

  assert.equal(key.length, 4);
});

test("empty documents produce an empty token stream", () => {
  const { document, parsed } = create("");
  assert.deepEqual(getSemanticTokens(document, parsed).data, []);
});
