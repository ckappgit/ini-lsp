import { SymbolKind, type DocumentSymbol } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument, IniProperty } from "../ini/types";
import { toLspRange } from "../ranges";

function propertySymbol(document: TextDocument, property: IniProperty): DocumentSymbol {
  return {
    name: property.key,
    detail: property.value,
    kind: SymbolKind.Property,
    range: toLspRange(document, property.range),
    selectionRange: toLspRange(document, property.keyRange),
  };
}

export function getDocumentSymbols(
  document: TextDocument,
  parsed: IniDocument,
): DocumentSymbol[] {
  const symbols: DocumentSymbol[] = parsed.globalProperties.map((property) =>
    propertySymbol(document, property),
  );

  for (let index = 0; index < parsed.sections.length; index += 1) {
    const section = parsed.sections[index];
    if (section === undefined) {
      continue;
    }
    const next = parsed.sections[index + 1];
    symbols.push({
      name: section.name || "<unnamed>",
      detail: `${section.properties.length} properties`,
      kind: SymbolKind.Namespace,
      range: toLspRange(document, {
        start: section.range.start,
        end: next === undefined ? parsed.text.length : next.range.start,
      }),
      selectionRange: toLspRange(document, section.nameRange),
      children: section.properties.map((property) => propertySymbol(document, property)),
    });
  }

  return symbols;
}
