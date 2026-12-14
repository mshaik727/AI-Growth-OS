declare module 'idb' {
  export function openDB(name: string, version?: number, options?: IDBOpenDBOptions): Promise<IDBDatabase>;
  export type DB = IDBDatabase;
  export interface IDBOpenDBOptions {
    upgrade(db: IDBDatabase, oldVersion: number, newVersion: number | null, event: IDBVersionChangeEvent): void;
    blocked?: () => void;
  }
}