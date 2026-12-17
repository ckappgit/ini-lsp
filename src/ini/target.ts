import { containsOffset } from "../ranges";
import type { IniDocument, IniProperty, IniSection } from "./types";

export type IniTarget =
  | { readonly type: "section"; readonly section: IniSection }
  | { readonly type: "property"; readonly property: IniProperty };

export function findTarget(document: IniDocument, offset: number): IniTarget | null {
  const property = document.properties.find(
    (candidate) =>
      candidate.keyRange.end > candidate.keyRange.start &&
      containsOffset(candidate.keyRange, offset),
  );
  if (property !== undefined) {
    return { type: "property", property };
  }

  const section = document.sections.find(
    (candidate) =>
      candidate.nameRange.end > candidate.nameRange.start &&
      containsOffset(candidate.nameRange, offset),
  );
  return section === undefined ? null : { type: "section", section };
}

export function isSameScope(left: IniProperty, right: IniProperty): boolean {
  if (left.section === null || right.section === null) {
    return left.section === null && right.section === null;
  }
  return left.section.name === right.section.name;
}

export function equivalentProperties(
  document: IniDocument,
  target: IniProperty,
): IniProperty[] {
  return document.properties.filter(
    (property) => property.key === target.key && isSameScope(property, target),
  );
}

export function equivalentSections(
  document: IniDocument,
  target: IniSection,
): IniSection[] {
  return document.sections.filter((section) => section.name === target.name);
}
