const path = require("node:path");
const { runTests } = require("@vscode/test-electron");

async function main() {
  const root = path.resolve(__dirname, "../..");
  await runTests({
    extensionDevelopmentPath: root,
    extensionTestsPath: path.resolve(__dirname, "index.js"),
    launchArgs: [
      path.join(root, "examples"),
      "--disable-extensions",
    ],
  });
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
