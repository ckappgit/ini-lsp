const test = require("node:test");
const assert = require("node:assert/strict");
const { createInitializationOptions } = require("../dist/client.js");

test("creates server initialization options from VS Code configuration", () => {
  const values = new Map([
    ["allowColonSeparator", false],
    ["allowInlineComments", true],
    ["allowGlobalProperties", false],
    ["duplicateKeySeverity", "error"],
    ["diagnosticsDebounceMs", 25],
  ]);
  const options = createInitializationOptions({
    get(section, fallback) {
      return values.has(section) ? values.get(section) : fallback;
    },
  });

  assert.deepEqual(options, {
    "ini-lsp": {
      allowColonSeparator: false,
      allowInlineComments: true,
      allowGlobalProperties: false,
      duplicateKeySeverity: "error",
      diagnosticsDebounceMs: 25,
    },
  });
});

test("uses server defaults when VS Code settings are absent", () => {
  const options = createInitializationOptions({
    get(_section, fallback) {
      return fallback;
    },
  });

  assert.deepEqual(options["ini-lsp"], {
    allowColonSeparator: true,
    allowInlineComments: false,
    allowGlobalProperties: true,
    duplicateKeySeverity: "warning",
    diagnosticsDebounceMs: 150,
  });
});
