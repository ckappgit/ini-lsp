#!/usr/bin/env node

import {
  createConnection,
  ErrorCodes,
  ProposedFeatures,
  ResponseError,
  TextDocumentSyncKind,
  type InitializeParams,
  type InitializeResult,
} from "vscode-languageserver/node";
import { DocumentService } from "./documents";
import { getCompletions } from "./features/completion";
import { getDocumentHighlights } from "./features/documentHighlight";
import { getDocumentSymbols } from "./features/documentSymbol";
import { getFoldingRanges } from "./features/foldingRange";
import { getHover } from "./features/hover";
import { getPrepareRename, getRenameEdit, RenameValidationError } from "./features/rename";
import { getSelectionRanges } from "./features/selectionRange";
import { getSemanticTokens, semanticTokensLegend } from "./features/semanticTokens";
import { defaultSettings, extractSettings } from "./settings";

const connection = createConnection(ProposedFeatures.all);
const documentService = new DocumentService(connection, defaultSettings);
let semanticTokensRefreshSupport = false;

connection.onInitialize((params: InitializeParams): InitializeResult => {
  documentService.updateSettings(extractSettings(params.initializationOptions));
  semanticTokensRefreshSupport =
    params.capabilities.workspace?.semanticTokens?.refreshSupport === true;
  return {
    capabilities: {
      textDocumentSync: TextDocumentSyncKind.Incremental,
      completionProvider: {
        triggerCharacters: ["["],
      },
      hoverProvider: true,
      documentSymbolProvider: true,
      foldingRangeProvider: true,
      documentHighlightProvider: true,
      selectionRangeProvider: true,
      renameProvider: {
        prepareProvider: true,
      },
      semanticTokensProvider: {
        legend: semanticTokensLegend,
        full: true,
      },
    },
    serverInfo: {
      name: "ini-lsp",
      version: "0.0.2",
    },
  };
});

connection.onDidChangeConfiguration((change) => {
  documentService.updateSettings(extractSettings(change.settings));
  if (semanticTokensRefreshSupport) {
    void connection.languages.semanticTokens.refresh().catch(() => undefined);
  }
});

connection.onCompletion((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? []
    : getCompletions(
        analysis.document,
        analysis.parsed,
        params.position,
        analysis.settings.allowColonSeparator,
      );
});

connection.onHover((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? null
    : getHover(analysis.document, analysis.parsed, params.position);
});

connection.onDocumentSymbol((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? []
    : getDocumentSymbols(analysis.document, analysis.parsed);
});

connection.onFoldingRanges((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? []
    : getFoldingRanges(analysis.document, analysis.parsed);
});

connection.onDocumentHighlight((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? []
    : getDocumentHighlights(analysis.document, analysis.parsed, params.position);
});

connection.onSelectionRanges((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? []
    : getSelectionRanges(analysis.document, analysis.parsed, params.positions);
});

connection.onPrepareRename((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? null
    : getPrepareRename(analysis.document, analysis.parsed, params.position);
});

connection.onRenameRequest((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  if (analysis === undefined) {
    return null;
  }
  try {
    return getRenameEdit(
      analysis.document,
      analysis.parsed,
      params.position,
      params.newName,
      analysis.settings.allowColonSeparator,
    );
  } catch (error) {
    if (error instanceof RenameValidationError) {
      throw new ResponseError(ErrorCodes.InvalidParams, error.message);
    }
    throw error;
  }
});

connection.languages.semanticTokens.on((params) => {
  const analysis = documentService.getAnalysis(params.textDocument.uri);
  return analysis === undefined
    ? { data: [] }
    : getSemanticTokens(analysis.document, analysis.parsed);
});

connection.onShutdown(() => {
  documentService.dispose();
});

documentService.listen();
connection.listen();
