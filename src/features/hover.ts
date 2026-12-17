import { MarkupKind, type Hover, type Position } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument } from "../ini/types";
import { containsOffset, toLspRange } from "../ranges";

export function getHover(
  document: TextDocument,
  parsed: IniDocument,
  position: Position,
): Hover | null {
  const offset = document.offsetAt(position);
  const comment = parsed.comments.find((candidate) =>
    containsOffset(candidate.contentRange, offset),
  );
  if (comment !== undefined) {
    return null;
  }

  const property = parsed.properties.find((candidate) =>
    containsOffset(candidate.range, offset),
  );

  if (property !== undefined) {
    const section = property.section === null ? "global" : `[${property.section.name}]`;
    return {
      contents: {
        kind: MarkupKind.PlainText,
        value: `Section: ${section}\nKey: ${property.key}\nValue: ${property.value || "<empty>"}`,
      },
      range: toLspRange(document, property.keyRange),
    };
  }

  const section = parsed.sections.find((candidate) =>
    containsOffset(candidate.range, offset),
  );
  if (section !== undefined) {
    const name = section.name || "<unnamed>";
    return {
      contents: {
        kind: MarkupKind.PlainText,
        value: `Section: [${name}]\nProperties in this block: ${section.properties.length}`,
      },
      range: toLspRange(document, section.nameRange),
    };
  }

  return null;
}
