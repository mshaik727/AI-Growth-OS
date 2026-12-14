declare module 'better-sqlite3' {
  export interface RunResult {
    changes: number;
    lastInsertRowid: number;
  }

  export function Database(filename: string, options?: { readOnly?: boolean }): any;
  export function exec(sql: string): void;
  export function prepare(sql: string): Statement;
  export function close(): void;

  interface Statement {
    run(...params: any[]): RunResult;
    get(...params: any[]): any;
    all(...params: any[]): any[];
    iterate(...params: any[]): IterableIterator<any>;
    columns(): string[];
    paramTypes(): Record<string, string>;
    stop(): void;
  }
}