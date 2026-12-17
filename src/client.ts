export interface ConfigurationReader {
  get<T>(section: string, defaultValue: T): T;
}

export function createInitializationOptions(
  configuration: ConfigurationReader,
): Record<string, unknown> {
  return {
    "ini-lsp": {
      allowColonSeparator: configuration.get("allowColonSeparator", true),
      allowInlineComments: configuration.get("allowInlineComments", false),
      allowGlobalProperties: configuration.get("allowGlobalProperties", true),
      duplicateKeySeverity: configuration.get("duplicateKeySeverity", "warning"),
      diagnosticsDebounceMs: configuration.get("diagnosticsDebounceMs", 150),
    },
  };
}
