import {
  CompletionItemKind,
  InsertTextFormat,
  TextEdit,
  type CompletionItem,
  type Position,
} from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument, IniProperty, IniSection } from "../ini/types";
import { containsOffset, toLspRange } from "../ranges";

function currentSection(document: IniDocument, line: number): IniSection | null {
  let result: IniSection | null = null;
  for (const section of document.sections) {
    if (section.line > line) {
      break;
    }
    result = section;
  }
  return result;
}

function sectionCompletions(
  document: TextDocument,
  parsed: IniDocument,
  position: Position,
  prefix: string,
  lineStart: number,
  offset: number,
): CompletionItem[] {
  const openingBracket = prefix.indexOf("[");
  const suffix = document.getText({
    start: position,
    end: { line: position.line, character: Number.MAX_SAFE_INTEGER },
  });
  const closingBracketIndex = suffix.indexOf("]");
  const hasClosingBracket = closingBracketIndex !== -1;
  const lineEnd = document.offsetAt(document.getLineRange(position.line).end);
  const editRange = toLspRange(document, {
    start: lineStart + openingBracket + 1,
    end: hasClosingBracket ? offset + closingBracketIndex : lineEnd,
  });
  const names = new Set<string>();
  const items: CompletionItem[] = [];

  for (const section of parsed.sections) {
    if (section.name.length === 0 || names.has(section.name)) {
      continue;
    }
    names.add(section.name);
    items.push({
      label: section.name,
      kind: CompletionItemKind.Module,
      detail: "INI section",
      sortText: `0:${section.name}`,
      textEdit: TextEdit.replace(editRange, `${section.name}${hasClosingBracket ? "" : "]"}`),
    });
  }
  return items;
}

function isInCurrentScope(property: IniProperty, section: IniSection | null): boolean {
  if (property.section === null || section === null) {
    return property.section === null && section === null;
  }
  return property.section.name === section.name;
}

function propertyCompletions(
  document: TextDocument,
  parsed: IniDocument,
  position: Position,
  prefix: string,
  lineStart: number,
  offset: number,
  allowColonSeparator: boolean,
): CompletionItem[] {
  const section = currentSection(parsed, position.line);
  const currentProperty = parsed.properties.find(
    (property: IniProperty) => property.line === position.line,
  );
  const firstContent = prefix.search(/\S/);
  const editingKey =
    currentProperty !== undefined && containsOffset(currentProperty.keyRange, offset);
  const suffix = document.getText({
    start: position,
    end: { line: position.line, character: Number.MAX_SAFE_INTEGER },
  });
  const suffixPattern = allowColonSeparator ? /^[^\s=:]*/ : /^[^\s=]*/;
  const suffixLength = suffixPattern.exec(suffix)?.[0].length ?? 0;
  const editRange = toLspRange(document, {
    start: editingKey
      ? currentProperty.keyRange.start
      : firstContent === -1
        ? offset
        : lineStart + firstContent,
    end: editingKey ? currentProperty.keyRange.end : offset + suffixLength,
  });
  const candidates = new Map<string, Set<string>>();

  for (const property of parsed.properties) {
    if (property === currentProperty || !isInCurrentScope(property, section)) {
      let origins = candidates.get(property.key);
      if (origins === undefined) {
        origins = new Set<string>();
        candidates.set(property.key, origins);
      }
      origins.add(property.section === null ? "global" : `[${property.section.name}]`);
    }
  }

  return [...candidates.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, origins]) => ({
      label: key,
      kind: CompletionItemKind.Property,
      detail: `INI key from ${[...origins].sort().join(", ")}`,
      sortText: `1:${key}`,
      textEdit: TextEdit.replace(editRange, key),
    }));
}

export function getCompletions(
  document: TextDocument,
  parsed: IniDocument,
  position: Position,
  allowColonSeparator = true,
): CompletionItem[] {
  const offset = document.offsetAt(position);
  const lineStart = document.offsetAt({ line: position.line, character: 0 });
  const prefix = document.getText({
    start: { line: position.line, character: 0 },
    end: position,
  });

  if (/^\s*[;#]/.test(prefix)) {
    return [];
  }

  if (/^\s*\[[^\]]*$/.test(prefix)) {
    return sectionCompletions(document, parsed, position, prefix, lineStart, offset);
  }

  if (
    parsed.comments.some(
      (comment) => comment.line === position.line && offset >= comment.contentRange.start,
    )
  ) {
    return [];
  }

  if (prefix.includes("=") || (allowColonSeparator && prefix.includes(":"))) {
    return [];
  }

  const items = propertyCompletions(
    document,
    parsed,
    position,
    prefix,
    lineStart,
    offset,
    allowColonSeparator,
  );
  if (prefix.trim().length === 0) {
    const insertRange = toLspRange(document, { start: lineStart, end: offset });
    items.push(
      {
        label: "[section]",
        kind: CompletionItemKind.Snippet,
        detail: "New INI section",
        sortText: "2:section",
        insertTextFormat: InsertTextFormat.Snippet,
        textEdit: TextEdit.replace(insertRange, "[${1:section}]"),
      },
      {
        label: "key = value",
        kind: CompletionItemKind.Snippet,
        detail: "New INI property",
        sortText: "2:property",
        insertTextFormat: InsertTextFormat.Snippet,
        textEdit: TextEdit.replace(insertRange, "${1:key} = ${2:value}"),
      },
    );
  }

  return items;
}
