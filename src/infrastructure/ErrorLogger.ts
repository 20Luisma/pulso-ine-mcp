export type LogLevel = 'info' | 'warn' | 'error';

export interface StructuredLogEntry {
  readonly timestamp: string;
  readonly level: LogLevel;
  readonly message: string;
  readonly context?: Record<string, unknown>;
}

export class ErrorLogger {
  private readonly sentryEnabled: boolean;

  constructor(private readonly sink: (line: string) => void = (line) => process.stderr.write(`${line}\n`)) {
    const dsn = process.env.SENTRY_DSN?.trim() ?? '';
    this.sentryEnabled = dsn.length > 0;
  }

  public isSentryConfigured(): boolean {
    return this.sentryEnabled;
  }

  public info(message: string, context?: Record<string, unknown>): void {
    this.emit('info', message, context);
  }

  public warn(message: string, context?: Record<string, unknown>): void {
    this.emit('warn', message, context);
  }

  public error(message: string, error?: unknown, context?: Record<string, unknown>): void {
    const errorPayload =
      error instanceof Error
        ? { errorName: error.name, errorMessage: error.message }
        : error !== undefined
          ? { errorDetail: String(error) }
          : undefined;

    const mergedContext =
      context || errorPayload ? { ...(context ?? {}), ...(errorPayload ?? {}) } : undefined;
    this.emit('error', message, mergedContext);
  }

  public installProcessHandlers(): void {
    process.on('uncaughtException', (err) => {
      this.error('Excepción no capturada en proceso Node.js', err);
    });
    process.on('unhandledRejection', (reason) => {
      this.error('Promesa rechazada sin manejador en proceso Node.js', reason);
    });
  }

  private emit(level: LogLevel, message: string, context?: Record<string, unknown>): void {
    try {
      const entry: StructuredLogEntry = {
        timestamp: new Date().toISOString(),
        level,
        message,
        ...(context ? { context } : {}),
      };
      this.sink(JSON.stringify(entry));
    } catch {
      // Fail-safe: el logger nunca debe romper la ejecución principal de la aplicación.
    }
  }
}
