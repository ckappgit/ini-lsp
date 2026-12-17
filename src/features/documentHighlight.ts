import {
  DocumentHighlightKind,
  type DocumentHighlight,
  type Position,
} from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument } from "../ini/types";
import { equivalentProperties, equivalentSections, findTarget } from "../ini/target";
import { toLspRange } from "../ranges";

export function getDocumentHighlights(
  document: TextDocument,
  parsed: IniDocument,
  position: Position,
): DocumentHighlight[] {
  const target = findTarget(parsed, document.offsetAt(position));
  if (target === null) {
    return [];
  }

  if (target.type === "section") {
    return equivalentSections(parsed, target.section).map((section) => ({
      range: toLspRange(document, section.nameRange),
      kind: DocumentHighlightKind.Write,
    }));
  }

  return equivalentProperties(parsed, target.property).map((property) => ({
    range: toLspRange(document, property.keyRange),
    kind: DocumentHighlightKind.Write,
  }));
}
