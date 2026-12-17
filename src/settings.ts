export type DuplicateKeySeverity = "error" | "warning" | "ignore";

export interface IniSettings {
  readonly allowColonSeparator: boolean;
  readonly allowInlineComments: boolean;
  readonly allowGlobalProperties: boolean;
  readonly duplicateKeySeverity: DuplicateKeySeverity;
  readonly diagnosticsDebounceMs: number;
}

export const defaultSettings: IniSettings = {
  allowColonSeparator: true,
  allowInlineComments: false,
  allowGlobalProperties: true,
  duplicateKeySeverity: "warning",
  diagnosticsDebounceMs: 150,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

export function normalizeSettings(value: unknown): IniSettings {
  if (!isRecord(value)) {
    return defaultSettings;
  }

  const severity = value.duplicateKeySeverity;
  const debounce = value.diagnosticsDebounceMs;

  return {
    allowColonSeparator: booleanValue(
      value.allowColonSeparator,
      defaultSettings.allowColonSeparator,
    ),
    allowInlineComments: booleanValue(
      value.allowInlineComments,
      defaultSettings.allowInlineComments,
    ),
    allowGlobalProperties: booleanValue(
      value.allowGlobalProperties,
      defaultSettings.allowGlobalProperties,
    ),
    duplicateKeySeverity:
      severity === "error" || severity === "warning" || severity === "ignore"
        ? severity
        : defaultSettings.duplicateKeySeverity,
    diagnosticsDebounceMs:
      typeof debounce === "number" && Number.isFinite(debounce)
        ? Math.max(0, Math.min(2000, Math.round(debounce)))
        : defaultSettings.diagnosticsDebounceMs,
  };
}

export function extractSettings(value: unknown): IniSettings {
  if (!isRecord(value)) {
    return defaultSettings;
  }

  if (isRecord(value["ini-lsp"])) {
    return normalizeSettings(value["ini-lsp"]);
  }

  if (isRecord(value.ini)) {
    return normalizeSettings(value.ini);
  }

  return normalizeSettings(value);
}
