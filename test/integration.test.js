const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const path = require("node:path");

class LspClient {
  constructor() {
    this.buffer = Buffer.alloc(0);
    this.nextId = 1;
    this.pending = new Map();
    this.notifications = [];
    this.waiters = [];
    this.stderr = "";
    this.child = spawn(process.execPath, [path.join(__dirname, "../dist/server.js"), "--stdio"], {
      cwd: path.join(__dirname, ".."),
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.exited = new Promise((resolve) => {
      this.child.once("exit", (code, signal) => resolve({ code, signal }));
    });
    this.child.stdout.on("data", (chunk) => this.receive(chunk));
    this.child.stderr.on("data", (chunk) => {
      this.stderr += chunk.toString();
    });
  }

  send(message) {
    const body = JSON.stringify({ jsonrpc: "2.0", ...message });
    const header = `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n`;
    this.child.stdin.write(header + body);
  }

  request(method, params) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Request ${method} timed out. ${this.stderr}`));
      }, 5000);
      this.pending.set(id, { resolve, reject, timer, method });
      this.send({ id, method, params });
    });
  }

  notify(method, params) {
    this.send({ method, params });
  }

  waitForNotification(method, predicate = () => true) {
    const index = this.notifications.findIndex(
      (message) => message.method === method && predicate(message.params),
    );
    if (index !== -1) {
      const [message] = this.notifications.splice(index, 1);
      return Promise.resolve(message.params);
    }

    return new Promise((resolve, reject) => {
      const waiter = { method, predicate, resolve, reject, timer: undefined };
      waiter.timer = setTimeout(() => {
        this.waiters = this.waiters.filter((candidate) => candidate !== waiter);
        reject(new Error(`Notification ${method} timed out. ${this.stderr}`));
      }, 5000);
      this.waiters.push(waiter);
    });
  }

  receive(chunk) {
    this.buffer = Buffer.concat([this.buffer, chunk]);
    while (true) {
      const headerEnd = this.buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) {
        return;
      }
      const header = this.buffer.subarray(0, headerEnd).toString("ascii");
      const match = /Content-Length: (\d+)/i.exec(header);
      if (match === null) {
        throw new Error(`Missing Content-Length header: ${header}`);
      }
      const length = Number(match[1]);
      const bodyStart = headerEnd + 4;
      if (this.buffer.length < bodyStart + length) {
        return;
      }
      const body = this.buffer.subarray(bodyStart, bodyStart + length).toString("utf8");
      this.buffer = this.buffer.subarray(bodyStart + length);
      this.handle(JSON.parse(body));
    }
  }

  handle(message) {
    if (message.id !== undefined && this.pending.has(message.id)) {
      const pending = this.pending.get(message.id);
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) {
        pending.reject(new Error(`${pending.method}: ${message.error.message}`));
      } else {
        pending.resolve(message.result);
      }
      return;
    }

    if (message.method !== undefined) {
      const index = this.waiters.findIndex(
        (waiter) => waiter.method === message.method && waiter.predicate(message.params),
      );
      if (index !== -1) {
        const [waiter] = this.waiters.splice(index, 1);
        clearTimeout(waiter.timer);
        waiter.resolve(message.params);
      } else {
        this.notifications.push(message);
      }
    }
  }

  stop() {
    if (this.child.exitCode === null && this.child.signalCode === null) {
      this.child.kill("SIGKILL");
    }
  }
}

const uri = "file:///integration.ini";

test("serves diagnostics and language features over stdio", async (t) => {
  const client = new LspClient();
  t.after(() => client.stop());

  const initialized = await client.request("initialize", {
    processId: null,
    rootUri: null,
    capabilities: {},
    initializationOptions: {
      "ini-lsp": { diagnosticsDebounceMs: 0 },
    },
  });
  assert.equal(initialized.serverInfo.name, "ini-lsp");
  assert.equal(initialized.serverInfo.version, "0.0.2");
  assert.equal(initialized.capabilities.textDocumentSync, 2);
  assert.equal(initialized.capabilities.documentHighlightProvider, true);
  assert.equal(initialized.capabilities.selectionRangeProvider, true);
  assert.equal(initialized.capabilities.renameProvider.prepareProvider, true);
  assert.ok(initialized.capabilities.semanticTokensProvider.legend.tokenTypes.includes("comment"));
  client.notify("initialized", {});
  client.notify("textDocument/didOpen", {
    textDocument: {
      uri,
      languageId: "ini",
      version: 1,
      text: "[server]\nkey=1\nkey=2\nbroken",
    },
  });

  const initial = await client.waitForNotification(
    "textDocument/publishDiagnostics",
    (params) => params.uri === uri && params.version === 1,
  );
  assert.deepEqual(
    initial.diagnostics.map((item) => item.code).sort(),
    ["duplicate-key", "missing-separator"],
  );
  assert.equal(initial.diagnostics.find((item) => item.code === "duplicate-key").severity, 2);

  const hover = await client.request("textDocument/hover", {
    textDocument: { uri },
    position: { line: 1, character: 1 },
  });
  assert.match(hover.contents.value, /Key: key/);

  const symbols = await client.request("textDocument/documentSymbol", {
    textDocument: { uri },
  });
  assert.equal(symbols[0].name, "server");
  assert.equal(symbols[0].children.length, 2);

  const semanticTokens = await client.request("textDocument/semanticTokens/full", {
    textDocument: { uri },
  });
  assert.ok(semanticTokens.data.length > 0);

  const selectionRanges = await client.request("textDocument/selectionRange", {
    textDocument: { uri },
    positions: [{ line: 1, character: 1 }],
  });
  assert.equal(selectionRanges.length, 1);
  assert.equal(selectionRanges[0].range.start.line, 1);

  const highlights = await client.request("textDocument/documentHighlight", {
    textDocument: { uri },
    position: { line: 1, character: 1 },
  });
  assert.deepEqual(highlights.map((item) => item.range.start.line), [1, 2]);

  const prepareRename = await client.request("textDocument/prepareRename", {
    textDocument: { uri },
    position: { line: 1, character: 1 },
  });
  assert.equal(prepareRename.placeholder, "key");

  const rename = await client.request("textDocument/rename", {
    textDocument: { uri },
    position: { line: 1, character: 1 },
    newName: "renamed",
  });
  assert.equal(rename.changes[uri].length, 2);
  await assert.rejects(
    client.request("textDocument/rename", {
      textDocument: { uri },
      position: { line: 1, character: 1 },
      newName: "bad=key",
    }),
    /not valid/,
  );

  client.notify("textDocument/didChange", {
    textDocument: { uri, version: 2 },
    contentChanges: [
      {
        range: {
          start: { line: 3, character: 0 },
          end: { line: 3, character: 6 },
        },
        text: "fixed=3",
      },
    ],
  });
  const changed = await client.waitForNotification(
    "textDocument/publishDiagnostics",
    (params) => params.uri === uri && params.version === 2,
  );
  assert.deepEqual(changed.diagnostics.map((item) => item.code), ["duplicate-key"]);

  client.notify("textDocument/didChange", {
    textDocument: { uri, version: 3 },
    contentChanges: [
      {
        range: {
          start: { line: 2, character: 0 },
          end: { line: 2, character: 5 },
        },
        text: "other=2",
      },
    ],
  });
  const valid = await client.waitForNotification(
    "textDocument/publishDiagnostics",
    (params) => params.uri === uri && params.version === 3,
  );
  assert.equal(valid.diagnostics.length, 0);

  client.notify("textDocument/didClose", { textDocument: { uri } });
  const closed = await client.waitForNotification(
    "textDocument/publishDiagnostics",
    (params) => params.uri === uri && params.version === undefined,
  );
  assert.equal(closed.diagnostics.length, 0);

  await client.request("shutdown", null);
  client.notify("exit");
  const exit = await client.exited;
  assert.equal(exit.code, 0, client.stderr);
});

test("debounced diagnostics publish only the latest rapid change", async (t) => {
  const client = new LspClient();
  const rapidUri = "file:///rapid.ini";
  t.after(() => client.stop());

  await client.request("initialize", {
    processId: null,
    rootUri: null,
    capabilities: {},
    initializationOptions: {
      "ini-lsp": { diagnosticsDebounceMs: 80 },
    },
  });
  client.notify("initialized", {});
  client.notify("textDocument/didOpen", {
    textDocument: {
      uri: rapidUri,
      languageId: "ini",
      version: 1,
      text: "broken",
    },
  });
  client.notify("textDocument/didChange", {
    textDocument: { uri: rapidUri, version: 2 },
    contentChanges: [{ text: "still broken" }],
  });
  client.notify("textDocument/didChange", {
    textDocument: { uri: rapidUri, version: 3 },
    contentChanges: [{ text: "fixed=1" }],
  });

  const latest = await client.waitForNotification(
    "textDocument/publishDiagnostics",
    (params) => params.uri === rapidUri && params.version === 3,
  );
  assert.equal(latest.diagnostics.length, 0);
  await new Promise((resolve) => setTimeout(resolve, 120));
  const stale = client.notifications.filter(
    (message) =>
      message.method === "textDocument/publishDiagnostics" &&
      message.params.uri === rapidUri,
  );
  assert.equal(stale.length, 0);

  client.notify("textDocument/didClose", { textDocument: { uri: rapidUri } });
  await client.waitForNotification(
    "textDocument/publishDiagnostics",
    (params) => params.uri === rapidUri && params.version === undefined,
  );
  await client.request("shutdown", null);
  client.notify("exit");
  const exit = await client.exited;
  assert.equal(exit.code, 0, client.stderr);
});
