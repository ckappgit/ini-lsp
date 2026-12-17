import {
  SemanticTokenModifiers,
  SemanticTokensBuilder,
  SemanticTokenTypes,
  type SemanticTokens,
  type SemanticTokensLegend,
} from "vscode-languageserver/node";
import type { TextDocument } from "vscode-languageserver-textdocument";
import type { IniDocument, OffsetRange } from "../ini/types";

export const semanticTokensLegend: SemanticTokensLegend = {
  tokenTypes: [
    SemanticTokenTypes.namespace,
    SemanticTokenTypes.property,
    SemanticTokenTypes.operator,
    SemanticTokenTypes.string,
    SemanticTokenTypes.comment,
  ],
  tokenModifiers: [SemanticTokenModifiers.declaration],
};

interface Token {
  readonly range: OffsetRange;
  readonly type: number;
  readonly modifiers: number;
}

export function getSemanticTokens(
  document: TextDocument,
  parsed: IniDocument,
): SemanticTokens {
  const tokens: Token[] = [];
  for (const section of parsed.sections) {
    tokens.push({ range: section.nameRange, type: 0, modifiers: 1 });
  }
  for (const property of parsed.properties) {
    tokens.push(
      { range: property.keyRange, type: 1, modifiers: 1 },
      { range: property.separatorRange, type: 2, modifiers: 0 },
      { range: property.valueRange, type: 3, modifiers: 0 },
    );
  }
  for (const comment of parsed.comments) {
    tokens.push({ range: comment.contentRange, type: 4, modifiers: 0 });
  }
  tokens.sort(
    (left, right) => left.range.start - right.range.start || left.range.end - right.range.end,
  );

  const builder = new SemanticTokensBuilder();
  for (const token of tokens) {
    if (token.range.end <= token.range.start) {
      continue;
    }
    const start = document.positionAt(token.range.start);
    const end = document.positionAt(token.range.end);
    if (start.line !== end.line) {
      continue;
    }
    builder.push(
      start.line,
      start.character,
      end.character - start.character,
      token.type,
      token.modifiers,
    );
  }
  return builder.build();
}
