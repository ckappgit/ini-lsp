const test = require("node:test");
const assert = require("node:assert/strict");
const { TextDocument } = require("vscode-languageserver-textdocument");
const { parseIni } = require("../dist/ini/parser.js");
const { defaultSettings } = require("../dist/settings.js");
const { getDocumentHighlights } = require("../dist/features/documentHighlight.js");
const { getPrepareRename, getRenameEdit } = require("../dist/features/rename.js");
const { getSelectionRanges } = require("../dist/features/selectionRange.js");

const fixture = [
  "root=0",
  "[server]",
  "host=local",
  "port=1",
  "[client]",
  "host=remote",
  "[server]",
  "host=again",
  "port=2",
  "",
].join("\n");

function create(text = fixture) {
  const document = TextDocument.create("file:///navigation.ini", "ini", 1, text);
  return { document, parsed: parseIni(text, defaultSettings) };
}

test("document highlights follow effective section scopes", () => {
  const { document, parsed } = create();
  const sections = getDocumentHighlights(document, parsed, { line: 1, character: 3 });
  const properties = getDocumentHighlights(document, parsed, { line: 2, character: 1 });
  const clientProperties = getDocumentHighlights(document, parsed, { line: 5, character: 1 });

  assert.deepEqual(sections.map((item) => item.range.start.line), [1, 6]);
  assert.deepEqual(properties.map((item) => item.range.start.line), [2, 7]);
  assert.deepEqual(clientProperties.map((item) => item.range.start.line), [5]);
  assert.deepEqual(getDocumentHighlights(document, parsed, { line: 2, character: 7 }), []);
});

test("prepare rename identifies only section names and keys", () => {
  const { document, parsed } = create();
  const section = getPrepareRename(document, parsed, { line: 1, character: 3 });
  const property = getPrepareRename(document, parsed, { line: 2, character: 1 });

  assert.equal(section.placeholder, "server");
  assert.equal(property.placeholder, "host");
  assert.equal(getPrepareRename(document, parsed, { line: 2, character: 7 }), null);
});

test("section rename updates all repeated headers", () => {
  const { document, parsed } = create();
  const edit = getRenameEdit(document, parsed, { line: 1, character: 3 }, "backend", true);
  const edits = edit.changes[document.uri];

  assert.equal(edits.length, 2);
  const updated = TextDocument.applyEdits(document, edits);
  assert.equal(updated.match(/\[backend\]/g).length, 2);
  assert.match(updated, /\[client\]/);
});

test("property rename updates only the matching effective scope", () => {
  const { document, parsed } = create();
  const edit = getRenameEdit(document, parsed, { line: 2, character: 1 }, "hostname", true);
  const edits = edit.changes[document.uri];

  assert.deepEqual(edits.map((item) => item.range.start.line), [2, 7]);
  const updated = TextDocument.applyEdits(document, edits);
  assert.match(updated, /hostname=local/);
  assert.match(updated, /hostname=again/);
  assert.match(updated, /host=remote/);
});

test("rename rejects collisions and invalid names", () => {
  const { document, parsed } = create();

  assert.throws(
    () => getRenameEdit(document, parsed, { line: 1, character: 3 }, "client", true),
    /already exists/,
  );
  assert.throws(
    () => getRenameEdit(document, parsed, { line: 2, character: 1 }, "port", true),
    /already exists/,
  );
  assert.throws(
    () => getRenameEdit(document, parsed, { line: 2, character: 1 }, "bad=key", true),
    /not valid/,
  );
  assert.throws(
    () => getRenameEdit(document, parsed, { line: 1, character: 3 }, "bad]", true),
    /section name/,
  );
});

test("selection ranges expand from values through properties and sections", () => {
  const { document, parsed } = create("; top\n[server]\nkey = value\n");
  const [selection] = getSelectionRanges(document, parsed, [{ line: 2, character: 8 }]);

  assert.deepEqual(selection.range, {
    start: { line: 2, character: 6 },
    end: { line: 2, character: 11 },
  });
  assert.deepEqual(selection.parent.range, {
    start: { line: 2, character: 0 },
    end: { line: 2, character: 11 },
  });
  assert.equal(selection.parent.parent.range.start.line, 1);
  assert.equal(selection.parent.parent.parent.range.start.line, 0);
});

test("selection ranges handle section headers and empty documents", () => {
  const header = create("[server]\nkey=value\n");
  const [selection] = getSelectionRanges(header.document, header.parsed, [
    { line: 0, character: 3 },
  ]);
  assert.equal(selection.range.start.character, 1);
  assert.equal(selection.parent.range.start.character, 0);

  const empty = create("");
  const [emptySelection] = getSelectionRanges(empty.document, empty.parsed, [
    { line: 0, character: 0 },
  ]);
  assert.deepEqual(emptySelection.range.start, { line: 0, character: 0 });
});
