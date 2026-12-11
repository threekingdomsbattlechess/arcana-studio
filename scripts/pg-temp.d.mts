export function findPgBin(): string | null;
export function startTempPostgres(opts?: { port?: number }): Promise<{ url: string; stop: () => Promise<void>; kill: () => void }>;
