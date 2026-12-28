// Types for scripts/zip-archive.mjs (imported by tests).
export interface ZipFileEntry {
  name: string;
  data: Buffer;
}
export function writeZip(entries: { name: string; data: Uint8Array }[]): Buffer;
export function readZip(bytes: Uint8Array): ZipFileEntry[];
export function zipEntry(entries: ZipFileEntry[], name: string): Buffer;
