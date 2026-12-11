export const MOCK_KEY: string;
export interface MockAi {
  port: number;
  url: string;
  log: Record<string, unknown>[];
  close: () => Promise<void>;
}
export function startMockAi(port?: number): Promise<MockAi>;
export function decodePng(b64: string): { width: number; height: number; data: Buffer };
