import type { Range } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { OffsetRange } from "./ini/types";

export function toLspRange(document: TextDocument, range: OffsetRange): Range {
  return {
    start: document.positionAt(range.start),
    end: document.positionAt(range.end),
  };
}

export function containsOffset(range: OffsetRange, offset: number): boolean {
  return offset >= range.start && offset <= range.end;
}
