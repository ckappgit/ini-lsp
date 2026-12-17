const assert = require("node:assert/strict");
const path = require("node:path");
const vscode = require("vscode");

async function waitFor(predicate, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await predicate();
    if (value) {
      return value;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("Timed out waiting for the language server.");
}

async function run() {
  const extension = vscode.extensions.getExtension("ckappgit.ini-lsp");
  assert.ok(extension, "The development extension was not found.");
  await extension.activate();

  const file = path.resolve(__dirname, "../../examples/example.ini");
  const uri = vscode.Uri.file(file);
  const document = await vscode.workspace.openTextDocument(uri);
  await vscode.window.showTextDocument(document);

  await waitFor(() =>
    vscode.languages
      .getDiagnostics(uri)
      .some((diagnostic) => diagnostic.code === "duplicate-key"),
  );

  const hovers = await vscode.commands.executeCommand(
    "vscode.executeHoverProvider",
    uri,
    new vscode.Position(5, 2),
  );
  const hoverText = hovers
    .flatMap((hover) => hover.contents)
    .map((content) => typeof content === "string" ? content : content.value)
    .join("\n");
  assert.match(hoverText, /Key:(?:&nbsp;|\s)host/);
  assert.match(hoverText, /Value:(?:&nbsp;|\s)localhost/);

  const highlights = await vscode.commands.executeCommand(
    "vscode.executeDocumentHighlights",
    uri,
    new vscode.Position(4, 3),
  );
  assert.equal(highlights.length, 2);

  const selectionRanges = await vscode.commands.executeCommand(
    "vscode.executeSelectionRangeProvider",
    uri,
    [new vscode.Position(5, 2)],
  );
  assert.equal(selectionRanges.length, 1);

  const semanticTokens = await vscode.commands.executeCommand(
    "vscode.provideDocumentSemanticTokens",
    uri,
  );
  assert.ok(semanticTokens.data.length > 0);

  const renameEdit = await vscode.commands.executeCommand(
    "vscode.executeDocumentRenameProvider",
    uri,
    new vscode.Position(4, 3),
    "backend",
  );
  assert.ok(renameEdit.size > 0);

  console.log("VS Code extension smoke tests passed.");
}

module.exports = { run };
