import type { Position, SelectionRange } from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument, IniSection, OffsetRange } from "../ini/types";
import { containsOffset, toLspRange } from "../ranges";

function sectionBlockRange(
  parsed: IniDocument,
  section: IniSection,
): OffsetRange {
  const index = parsed.sections.indexOf(section);
  const next = index === -1 ? undefined : parsed.sections[index + 1];
  return {
    start: section.range.start,
    end: next === undefined ? parsed.text.length : next.range.start,
  };
}

function rangesAtOffset(parsed: IniDocument, offset: number): OffsetRange[] {
  const ranges: OffsetRange[] = [];
  const add = (range: OffsetRange): void => {
    if (
      containsOffset(range, offset) &&
      !ranges.some((candidate) => candidate.start === range.start && candidate.end === range.end)
    ) {
      ranges.push(range);
    }
  };

  const comment = parsed.comments.find((candidate) =>
    containsOffset(candidate.contentRange, offset),
  );
  if (comment !== undefined) {
    add(comment.contentRange);
  }

  const property = parsed.properties.find((candidate) => containsOffset(candidate.range, offset));
  if (property !== undefined) {
    if (property.valueRange.end > property.valueRange.start) {
      add(property.valueRange);
    }
    add(property.keyRange);
    add(property.range);
  }

  const header = parsed.sections.find((candidate) => containsOffset(candidate.range, offset));
  if (header !== undefined) {
    add(header.nameRange);
    add(header.range);
  }

  const section = property?.section ?? header ?? parsed.sections.find((candidate) =>
    containsOffset(sectionBlockRange(parsed, candidate), offset),
  );
  if (section !== undefined && section !== null) {
    add(sectionBlockRange(parsed, section));
  }

  add({ start: 0, end: parsed.text.length });
  return ranges.sort(
    (left, right) =>
      left.end - left.start - (right.end - right.start) || right.start - left.start,
  );
}

export function getSelectionRanges(
  document: TextDocument,
  parsed: IniDocument,
  positions: Position[],
): SelectionRange[] {
  return positions.map((position) => {
    const ranges = rangesAtOffset(parsed, document.offsetAt(position));
    let selection: SelectionRange | undefined;
    for (let index = ranges.length - 1; index >= 0; index -= 1) {
      const range = ranges[index];
      if (range !== undefined) {
        selection = {
          range: toLspRange(document, range),
          ...(selection === undefined ? {} : { parent: selection }),
        };
      }
    }
    return selection ?? { range: toLspRange(document, { start: 0, end: 0 }) };
  });
}
