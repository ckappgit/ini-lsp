const test = require("node:test");
const assert = require("node:assert/strict");
const { TextDocument } = require("vscode-languageserver-textdocument");
const { parseIni } = require("../dist/ini/parser.js");
const { defaultSettings } = require("../dist/settings.js");
const { getCompletions } = require("../dist/features/completion.js");
const { getHover } = require("../dist/features/hover.js");
const { getDocumentSymbols } = require("../dist/features/documentSymbol.js");
const { getFoldingRanges } = require("../dist/features/foldingRange.js");

function create(text) {
  const document = TextDocument.create("file:///features.ini", "ini", 1, text);
  return { document, parsed: parseIni(text, defaultSettings) };
}

test("hover describes properties and sections", () => {
  const { document, parsed } = create("[server]\nhost = localhost\nport = 8080\n");
  const property = getHover(document, parsed, { line: 1, character: 2 });
  const section = getHover(document, parsed, { line: 0, character: 3 });

  assert.match(property.contents.value, /Section: \[server\]/);
  assert.match(property.contents.value, /Key: host/);
  assert.match(property.contents.value, /Value: localhost/);
  assert.match(section.contents.value, /Properties in this block: 2/);
  assert.equal(getHover(document, parsed, { line: 3, character: 0 }), null);
});

test("hover ranges use UTF-16 positions", () => {
  const { document, parsed } = create("a\u{1F600}b = smile\n");
  const hover = getHover(document, parsed, { line: 0, character: 1 });

  assert.equal(hover.range.start.character, 0);
  assert.equal(hover.range.end.character, 4);
});

test("document symbols contain nested section properties", () => {
  const { document, parsed } = create("root=yes\n[server]\nhost=localhost\n[client]\nhost=remote\n");
  const symbols = getDocumentSymbols(document, parsed);

  assert.equal(symbols.length, 3);
  assert.equal(symbols[0].name, "root");
  assert.equal(symbols[1].name, "server");
  assert.equal(symbols[1].children[0].name, "host");
  assert.equal(symbols[2].children[0].detail, "remote");
});

test("folding ranges cover comment blocks and non-empty sections", () => {
  const { document, parsed } = create(
    "; one\n; two\n\n[server]\nhost=localhost\nport=8080\n\n[client]\nhost=remote\n",
  );
  const ranges = getFoldingRanges(document, parsed);

  assert.deepEqual(
    ranges.map((range) => [range.startLine, range.endLine, range.kind]),
    [
      [0, 1, "comment"],
      [3, 5, "region"],
      [7, 8, "region"],
    ],
  );
});

test("section completion replaces the partial name and adds a closing bracket", () => {
  const { document, parsed } = create("[server]\nkey=value\n[client]\nkey=value\n\n[cl");
  const items = getCompletions(document, parsed, { line: 5, character: 3 });
  const client = items.find((item) => item.label === "client");

  assert.ok(client);
  assert.equal(client.textEdit.newText, "client]");
  assert.deepEqual(client.textEdit.range, {
    start: { line: 5, character: 1 },
    end: { line: 5, character: 3 },
  });
  assert.ok(items.every((item) => item.label !== "[section]"));

  const closed = create("[client]\n[cl]\n");
  const closedItems = getCompletions(closed.document, closed.parsed, { line: 1, character: 3 });
  const closedClient = closedItems.find((item) => item.label === "client");
  assert.equal(closedClient.textEdit.newText, "client");
  assert.deepEqual(closedClient.textEdit.range, {
    start: { line: 1, character: 1 },
    end: { line: 1, character: 3 },
  });
});

test("property completion uses other scopes and includes snippets on blank lines", () => {
  const { document, parsed } = create("[server]\nhost=local\nport=1\n\n[client]\nhost=remote\n");
  const items = getCompletions(document, parsed, { line: 3, character: 0 });

  assert.ok(items.some((item) => item.label === "host"));
  assert.ok(items.some((item) => item.label === "[section]"));
  assert.ok(items.some((item) => item.label === "key = value"));
  assert.ok(items.every((item) => item.label !== "port"));
});

test("completion stays out of comments and values", () => {
  const comment = create("# comment\n");
  const value = create("key = value\n");

  assert.deepEqual(getCompletions(comment.document, comment.parsed, { line: 0, character: 4 }), []);
  assert.deepEqual(getCompletions(value.document, value.parsed, { line: 0, character: 7 }), []);
});

test("property completion replaces the whole existing key", () => {
  const { document, parsed } = create("[client]\nhostname=remote\n[server]\nhost=local\n");
  const items = getCompletions(document, parsed, { line: 3, character: 2 });
  const hostname = items.find((item) => item.label === "hostname");

  assert.ok(hostname);
  assert.deepEqual(hostname.textEdit.range, {
    start: { line: 3, character: 0 },
    end: { line: 3, character: 4 },
  });
});

test("property completion treats repeated section headers as one effective scope", () => {
  const { document, parsed } = create("[server]\nhost=local\n[server]\n\n[client]\ntimeout=30\n");
  const items = getCompletions(document, parsed, { line: 3, character: 0 });

  assert.ok(items.every((item) => item.label !== "host"));
  assert.ok(items.some((item) => item.label === "timeout"));
});

test("property completion respects the colon separator setting", () => {
  const { document, parsed } = create("[client]\nport=1\n[server]\npo:");
  const enabled = getCompletions(document, parsed, { line: 3, character: 3 }, true);
  const disabled = getCompletions(document, parsed, { line: 3, character: 3 }, false);

  assert.deepEqual(enabled, []);
  assert.ok(disabled.some((item) => item.label === "port"));
});

test("hover and completion ignore inline comment content", () => {
  const text = "[server] # heading\nkey=value # note\n";
  const document = TextDocument.create("file:///inline.ini", "ini", 1, text);
  const parsed = parseIni(text, { ...defaultSettings, allowInlineComments: true });

  assert.equal(getHover(document, parsed, { line: 1, character: 14 }), null);
  assert.deepEqual(getCompletions(document, parsed, { line: 0, character: 15 }), []);
});
