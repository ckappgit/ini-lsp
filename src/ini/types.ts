export interface OffsetRange {
  readonly start: number;
  readonly end: number;
}

export type IniSeverity = "error" | "warning";

export interface IniDiagnostic {
  readonly code: string;
  readonly message: string;
  readonly range: OffsetRange;
  readonly severity: IniSeverity;
  readonly relatedRange?: OffsetRange;
  readonly relatedMessage?: string;
}

export interface IniComment {
  readonly kind: "comment";
  readonly line: number;
  readonly inline: boolean;
  readonly range: OffsetRange;
  readonly contentRange: OffsetRange;
}

export interface IniProperty {
  readonly kind: "property";
  readonly line: number;
  readonly key: string;
  readonly value: string;
  readonly rawValue: string;
  readonly range: OffsetRange;
  readonly keyRange: OffsetRange;
  readonly separatorRange: OffsetRange;
  readonly valueRange: OffsetRange;
  readonly section: IniSection | null;
}

export interface IniSection {
  readonly kind: "section";
  readonly line: number;
  readonly name: string;
  readonly range: OffsetRange;
  readonly nameRange: OffsetRange;
  readonly properties: IniProperty[];
}

export interface IniDocument {
  readonly text: string;
  readonly sections: IniSection[];
  readonly properties: IniProperty[];
  readonly globalProperties: IniProperty[];
  readonly comments: IniComment[];
  readonly issues: IniDiagnostic[];
}

export interface IniParseOptions {
  readonly allowColonSeparator: boolean;
  readonly allowInlineComments: boolean;
}
