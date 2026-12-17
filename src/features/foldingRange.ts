import { FoldingRangeKind, type FoldingRange } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument } from "../ini/types";

function isBlankLine(document: TextDocument, line: number): boolean {
  return document.getText(document.getLineRange(line)).trim().length === 0;
}

export function getFoldingRanges(
  document: TextDocument,
  parsed: IniDocument,
): FoldingRange[] {
  const ranges: FoldingRange[] = [];

  for (let index = 0; index < parsed.sections.length; index += 1) {
    const section = parsed.sections[index];
    if (section === undefined) {
      continue;
    }
    const next = parsed.sections[index + 1];
    let endLine = next === undefined ? document.lineCount - 1 : next.line - 1;
    while (endLine > section.line && isBlankLine(document, endLine)) {
      endLine -= 1;
    }
    if (endLine > section.line) {
      ranges.push({
        startLine: section.line,
        endLine,
        kind: FoldingRangeKind.Region,
      });
    }
  }

  let blockStart = -1;
  let previousLine = -2;
  const flushComments = (): void => {
    if (blockStart >= 0 && previousLine > blockStart) {
      ranges.push({
        startLine: blockStart,
        endLine: previousLine,
        kind: FoldingRangeKind.Comment,
      });
    }
    blockStart = -1;
  };

  for (const comment of parsed.comments) {
    if (comment.inline) {
      continue;
    }
    if (comment.line !== previousLine + 1) {
      flushComments();
      blockStart = comment.line;
    } else if (blockStart === -1) {
      blockStart = comment.line;
    }
    previousLine = comment.line;
  }
  flushComments();

  return ranges.sort((left, right) => left.startLine - right.startLine);
}
