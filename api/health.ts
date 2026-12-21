import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiCors } from '../lib/apiCors';

export default function handler(req: IncomingMessage, res: ServerResponse) {
  if (handleApiCors(req, res)) return;
  const groqConfigured = Boolean(process.env.GROQ_API_KEY?.trim());
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(
    JSON.stringify({
      ok: true,
      service: 'yalla-arabi',
      runtime: 'vercel-serverless',
      wsSupported: false,
      groqConfigured,
      geminiConfigured,
      primaryProvider: groqConfigured ? 'groq' : geminiConfigured ? 'gemini' : 'none',
    })
  );
}
