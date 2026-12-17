import {
  DiagnosticSeverity,
  TextDocuments,
  type Connection,
  type Diagnostic,
} from "vscode-languageserver/node";
import { TextDocument } from "vscode-languageserver-textdocument";
import { analyzeIni } from "./ini/analyzer";
import { parseIni } from "./ini/parser";
import type { IniDiagnostic, IniDocument } from "./ini/types";
import { toLspRange } from "./ranges";
import type { IniSettings } from "./settings";

export interface DocumentAnalysis {
  readonly document: TextDocument;
  readonly parsed: IniDocument;
  readonly diagnostics: IniDiagnostic[];
  readonly settings: IniSettings;
}

interface CachedAnalysis {
  readonly version: number;
  readonly analysis: DocumentAnalysis;
}

export class DocumentService {
  private readonly documents = new TextDocuments(TextDocument);
  private readonly cache = new Map<string, CachedAnalysis>();
  private readonly timers = new Map<string, NodeJS.Timeout>;
  private settings: IniSettings;

  public constructor(
    private readonly connection: Connection,
    settings: IniSettings,
  ) {
    this.settings = settings;
    this.documents.onDidChangeContent((event) =>
      this.scheduleValidation(event.document, this.settings.diagnosticsDebounceMs),
    );
    this.documents.onDidClose((event) => this.closeDocument(event.document.uri));
  }

  public listen(): void {
    this.documents.listen(this.connection);
  }

  public getAnalysis(uri: string): DocumentAnalysis | undefined {
    const document = this.documents.get(uri);
    return document === undefined ? undefined : this.analyze(document);
  }

  public updateSettings(settings: IniSettings): void {
    this.settings = settings;
    this.cache.clear();
    for (const document of this.documents.all()) {
      this.scheduleValidation(document, 0);
    }
  }

  public dispose(): void {
    for (const timer of this.timers.values()) {
      clearTimeout(timer);
    }
    this.timers.clear();
    this.cache.clear();
  }

  private analyze(document: TextDocument): DocumentAnalysis {
    const cached = this.cache.get(document.uri);
    if (cached !== undefined && cached.version === document.version) {
      return cached.analysis;
    }

    const parsed = parseIni(document.getText(), this.settings);
    const diagnostics = analyzeIni(parsed, this.settings);
    const analysis = { document, parsed, diagnostics, settings: this.settings };
    this.cache.set(document.uri, { version: document.version, analysis });
    return analysis;
  }

  private scheduleValidation(document: TextDocument, delay: number): void {
    const existing = this.timers.get(document.uri);
    if (existing !== undefined) {
      clearTimeout(existing);
    }

    const timer = setTimeout(() => {
      this.timers.delete(document.uri);
      const latest = this.documents.get(document.uri);
      if (latest === undefined) {
        return;
      }
      const analysis = this.analyze(latest);
      void this.connection.sendDiagnostics({
        uri: latest.uri,
        version: latest.version,
        diagnostics: this.toDiagnostics(analysis),
      });
    }, delay);
    this.timers.set(document.uri, timer);
  }

  private toDiagnostics(analysis: DocumentAnalysis): Diagnostic[] {
    return analysis.diagnostics.map((item) => {
      const diagnostic: Diagnostic = {
        range: toLspRange(analysis.document, item.range),
        message: item.message,
        severity:
          item.severity === "error" ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning,
        code: item.code,
        source: "ini-lsp",
      };
      if (item.relatedRange !== undefined && item.relatedMessage !== undefined) {
        diagnostic.relatedInformation = [
          {
            location: {
              uri: analysis.document.uri,
              range: toLspRange(analysis.document, item.relatedRange),
            },
            message: item.relatedMessage,
          },
        ];
      }
      return diagnostic;
    });
  }

  private closeDocument(uri: string): void {
    const timer = this.timers.get(uri);
    if (timer !== undefined) {
      clearTimeout(timer);
      this.timers.delete(uri);
    }
    this.cache.delete(uri);
    void this.connection.sendDiagnostics({ uri, diagnostics: [] });
  }
}
