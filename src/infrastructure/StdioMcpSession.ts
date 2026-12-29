import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { createInterface, type Interface } from 'node:readline';

interface PendingRequest {
  readonly resolve: (value: unknown) => void;
  readonly reject: (reason: Error) => void;
}

interface JsonRpcResponse {
  readonly id?: number;
  readonly result?: unknown;
  readonly error?: { readonly code?: number; readonly message?: string };
}

export interface McpSessionLike {
  callTool(request: { name: string; arguments: Record<string, unknown> }): Promise<unknown>;
  close(): Promise<void>;
  isAlive?(): boolean;
}

export class StdioMcpSession implements McpSessionLike {
  private proc: ChildProcessWithoutNullStreams | null = null;
  private rl: Interface | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();

  constructor(
    private readonly command: string,
    private readonly args: readonly string[],
    private readonly onExit?: (reason: string) => void,
  ) {}

  public isAlive(): boolean {
    return this.proc !== null && !this.proc.killed && this.proc.exitCode === null;
  }

  public async connect(): Promise<void> {
    const proc = spawn(this.command, [...this.args], {
      stdio: ['pipe', 'pipe', 'pipe'],
      shell: false,
    });
    this.proc = proc;

    const rl = createInterface({ input: proc.stdout });
    this.rl = rl;

    rl.on('line', (line) => {
      const trimmed = line.trim();
      if (!trimmed.startsWith('{')) return;
      try {
        const msg = JSON.parse(trimmed) as JsonRpcResponse;
        if (typeof msg.id !== 'number') return;
        const pending = this.pending.get(msg.id);
        if (!pending) return;
        this.pending.delete(msg.id);
        if (msg.error) {
          pending.reject(new Error(msg.error.message ?? 'Error MCP JSON-RPC'));
        } else {
          pending.resolve(msg.result);
        }
      } catch {
        // Ignora líneas no JSON emitidas por el subproceso
      }
    });

    const failAll = (reason: Error): void => {
      for (const [, req] of this.pending) {
        req.reject(reason);
      }
      this.pending.clear();
    };

    proc.on('error', (err) => {
      failAll(err);
      this.onExit?.(err.message);
    });
    proc.on('exit', (code) => {
      const msg = `Subproceso MCP finalizado (código ${String(code ?? 'null')}).`;
      failAll(new Error(msg));
      this.onExit?.(msg);
    });

    await this.sendRequest('initialize', {
      protocolVersion: '2024-11-05',
      capabilities: {},
      clientInfo: { name: 'pulso-ine-mcp', version: '0.1.0' },
    });

    this.sendNotification('notifications/initialized', {});
  }

  public async callTool(request: { name: string; arguments: Record<string, unknown> }): Promise<unknown> {
    return this.sendRequest('tools/call', {
      name: request.name,
      arguments: request.arguments,
    });
  }

  public async close(): Promise<void> {
    this.rl?.close();
    this.rl = null;
    if (this.proc && !this.proc.killed) {
      this.proc.kill();
    }
    this.proc = null;
  }

  private sendNotification(method: string, params: Record<string, unknown>): void {
    if (!this.proc || this.proc.killed) return;
    const payload = JSON.stringify({ jsonrpc: '2.0', method, params });
    this.proc.stdin.write(`${payload}\n`);
  }

  private sendRequest(method: string, params: Record<string, unknown>): Promise<unknown> {
    return new Promise((resolve, reject) => {
      if (!this.proc || this.proc.killed) {
        reject(new Error('Sesión MCP stdio cerrada.'));
        return;
      }
      const id = this.nextId++;
      this.pending.set(id, { resolve, reject });
      const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params });
      this.proc.stdin.write(`${payload}\n`);
    });
  }
}
