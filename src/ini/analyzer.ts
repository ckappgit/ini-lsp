import type { IniSettings } from "../settings";
import type { IniDiagnostic, IniDocument, IniProperty } from "./types";

function propertyGroup(property: IniProperty): string {
  return property.section === null ? "global" : `section:${property.section.name}`;
}

export function analyzeIni(
  document: IniDocument,
  settings: Pick<IniSettings, "allowGlobalProperties" | "duplicateKeySeverity">,
): IniDiagnostic[] {
  const diagnostics = [...document.issues];

  if (!settings.allowGlobalProperties) {
    for (const property of document.globalProperties) {
      diagnostics.push({
        code: "global-property",
        message: "Properties outside a section are not allowed.",
        range: property.keyRange,
        severity: "error",
      });
    }
  }

  if (settings.duplicateKeySeverity !== "ignore") {
    const groups = new Map<string, Map<string, IniProperty[]>>();
    for (const property of document.properties) {
      const groupName = propertyGroup(property);
      let keys = groups.get(groupName);
      if (keys === undefined) {
        keys = new Map<string, IniProperty[]>();
        groups.set(groupName, keys);
      }
      const occurrences = keys.get(property.key);
      if (occurrences === undefined) {
        keys.set(property.key, [property]);
      } else {
        occurrences.push(property);
      }
    }

    for (const keys of groups.values()) {
      for (const occurrences of keys.values()) {
        const first = occurrences[0];
        if (first === undefined) {
          continue;
        }
        for (const duplicate of occurrences.slice(1)) {
          const location =
            duplicate.section === null
              ? "the global scope"
              : `section [${duplicate.section.name}]`;
          diagnostics.push({
            code: "duplicate-key",
            message: `Duplicate key "${duplicate.key}" in ${location}.`,
            range: duplicate.keyRange,
            severity: settings.duplicateKeySeverity,
            relatedRange: first.keyRange,
            relatedMessage: "The first definition is here.",
          });
        }
      }
    }
  }

  return diagnostics.sort((left, right) => left.range.start - right.range.start);
}
