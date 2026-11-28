import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env from monorepo root first, then fallback to server/.env
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export interface AppConfig {
  geminiApiKey: string;
  geminiModel: string;
  port: number;
  demoMode: boolean;
}

export const config: AppConfig = {
  geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
  geminiModel: (process.env.GEMINI_MODEL ?? 'gemini-3-flash-preview').trim() || 'gemini-3-flash-preview',
  port: Number(process.env.PORT ?? 3001) || 3001,
  demoMode: (process.env.DEMO_MODE ?? 'true').toLowerCase() !== 'false',
};
