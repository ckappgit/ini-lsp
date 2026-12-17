import {
  TextEdit,
  type Position,
  type PrepareRenameResult,
  type WorkspaceEdit,
} from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument, IniProperty } from "../ini/types";
import {
  equivalentProperties,
  equivalentSections,
  findTarget,
  isSameScope,
} from "../ini/target";
import { toLspRange } from "../ranges";

export class RenameValidationError extends Error {}

function validateSectionName(name: string): void {
  if (name.length === 0 || name.trim() !== name || /[\[\]\r\n]/.test(name)) {
    throw new RenameValidationError(
      "A section name must be non-empty, trimmed, and free of brackets and line breaks.",
    );
  }
}

function validatePropertyKey(key: string, allowColonSeparator: boolean): void {
  const invalidStart = key.startsWith("[") || key.startsWith(";") || key.startsWith("#");
  if (
    key.length === 0 ||
    key.trim() !== key ||
    invalidStart ||
    /[\r\n=]/.test(key) ||
    (allowColonSeparator && key.includes(":"))
  ) {
    throw new RenameValidationError("The property key is not valid for the current INI dialect.");
  }
}

function assertPropertyNameIsAvailable(
  parsed: IniDocument,
  target: IniProperty,
  newName: string,
): void {
  if (newName === target.key) {
    return;
  }
  const collision = parsed.properties.some(
    (property) =>
      property.key === newName && isSameScope(property, target),
  );
  if (collision) {
    throw new RenameValidationError(`The key "${newName}" already exists in this scope.`);
  }
}

export function getPrepareRename(
  document: TextDocument,
  parsed: IniDocument,
  position: Position,
): PrepareRenameResult | null {
  const target = findTarget(parsed, document.offsetAt(position));
  if (target === null) {
    return null;
  }
  return target.type === "section"
    ? {
        range: toLspRange(document, target.section.nameRange),
        placeholder: target.section.name,
      }
    : {
        range: toLspRange(document, target.property.keyRange),
        placeholder: target.property.key,
      };
}

export function getRenameEdit(
  document: TextDocument,
  parsed: IniDocument,
  position: Position,
  newName: string,
  allowColonSeparator: boolean,
): WorkspaceEdit | null {
  const target = findTarget(parsed, document.offsetAt(position));
  if (target === null) {
    return null;
  }

  let edits: TextEdit[];
  if (target.type === "section") {
    validateSectionName(newName);
    if (
      newName !== target.section.name &&
      parsed.sections.some((section) => section.name === newName)
    ) {
      throw new RenameValidationError(`The section [${newName}] already exists.`);
    }
    edits = equivalentSections(parsed, target.section).map((section) =>
      TextEdit.replace(toLspRange(document, section.nameRange), newName),
    );
  } else {
    validatePropertyKey(newName, allowColonSeparator);
    assertPropertyNameIsAvailable(parsed, target.property, newName);
    edits = equivalentProperties(parsed, target.property).map((property) =>
      TextEdit.replace(toLspRange(document, property.keyRange), newName),
    );
  }

  return { changes: { [document.uri]: edits } };
}
