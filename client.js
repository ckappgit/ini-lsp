const path = require("node:path");
const { commands, workspace } = require("vscode");
const { LanguageClient, TransportKind } = require("vscode-languageclient/node");
const { createInitializationOptions } = require("./dist/client.js");

let client;

async function activate(context) {
  const serverModule = context.asAbsolutePath(path.join("dist", "server.js"));
  const serverOptions = {
    module: serverModule,
    transport: TransportKind.stdio,
  };
  const clientOptions = {
    documentSelector: [
      { scheme: "file", language: "ini" },
      { scheme: "untitled", language: "ini" },
    ],
    synchronize: {
      configurationSection: "inilsp",
    },
    initializationOptions: createInitializationOptions(workspace.getConfiguration("inilsp")),
  };

  client = new LanguageClient(
    "inilsp",
    "INI Language Server",
    serverOptions,
    clientOptions,
  );

  context.subscriptions.push(
    commands.registerCommand("inilsp.restartServer", async () => {
      await client?.restart();
    }),
  );

  await client.start();
}

function deactivate() {
  return client?.stop();
}

module.exports = { activate, deactivate };
