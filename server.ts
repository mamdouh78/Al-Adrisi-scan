import 'dotenv/config';
import express, { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '25mb' }));

  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (
      origin &&
      (origin === 'capacitor://localhost' ||
        origin === 'https://localhost' ||
        origin === 'http://localhost' ||
        origin.startsWith('http://localhost:') ||
        origin.startsWith('https://'))
    ) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/version', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    try {
      const pkgPath = path.resolve(__dirname, 'package.json');
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8')) as { version?: string };
      const rawVersion = String(pkg.version || '1.7.0').replace(/^v/, '');
      res.json({
        version: `v${rawVersion}`,
        rawVersion,
        appName: 'الإدريسي سكان',
        serverTime: new Date().toISOString(),
      });
    } catch {
      res.json({
        version: 'v1.7.0',
        rawVersion: '1.7.0',
        appName: 'الإدريسي سكان',
        serverTime: new Date().toISOString(),
      });
    }
  });

  app.post('/api/ocr', async (req: Request, res: Response) => {
    try {
      const {
        imageBase64,
        mimeType = 'image/jpeg',
        languageHint = 'auto',
        outputFormat = 'text',
      } = req.body ?? {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'MISSING_IMAGE', message: 'Image data is required.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message: 'GEMINI_API_KEY is not configured in server secrets.',
        });
        return;
      }

      const cleanedBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;

      const langInstruction =
        languageHint === 'ar'
          ? 'The document is primarily in Arabic (may contain English numbers/terms).'
          : languageHint === 'en'
            ? 'The document is primarily in English.'
            : 'The document may contain Arabic, English, or both languages mixed.';

      const prompt =
        outputFormat === 'csv'
          ? [
              'Extract all tables, invoices, financial sheets, lists, or structured data rows from this scanned image into clean, structured RFC-4180 CSV format.',
              langInstruction,
              'Ensure each row has consistent columns. If table headers exist, make the first row the header row (e.g., Item, Qty, Price, Total or البيان, الكمية, السعر, الإجمالي).',
              'Use comma delimiters, wrap text fields containing commas or quotes in double quotes, preserve numbers, currency symbols, and Arabic/English text with 100% precision.',
              'If the document is a receipt or invoice, extract item names, quantities, unit prices, and totals accurately into columns.',
              'Return ONLY raw CSV rows without markdown code fences or commentary.',
            ].join(' ')
          : [
              'Extract all readable text accurately from this scanned document, book page, form, or ID card image.',
              langInstruction,
              'Preserve natural reading order, headings, paragraphs, bullet lists, signature lines, and key-value pairs.',
              'For Arabic text, ensure accurate spelling, diacritics where present, numerals, and right-to-left line structure without reversing words.',
              'Return ONLY the extracted text cleanly formatted without markdown code fences or extra commentary.',
            ].join(' ');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: typeof mimeType === 'string' ? mimeType : 'image/jpeg',
                data: cleanedBase64,
              },
            },
            { text: prompt },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a high-precision bilingual Arabic and English OCR engine. Output only the exact extracted text faithfully.',
        },
      });

      const extractedText = (response.text ?? '').trim();
      res.json({ text: extractedText });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'OCR processing failed.';
      console.error('OCR error:', message);
      res.status(500).json({
        error: 'OCR_FAILED',
        message,
      });
    }
  });

  app.post('/api/detect-edges', async (req: Request, res: Response) => {
    try {
      const { imageBase64, mimeType = 'image/jpeg' } = req.body ?? {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'MISSING_IMAGE', message: 'Image data is required.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message: 'GEMINI_API_KEY is not configured in server secrets.',
        });
        return;
      }

      const cleanedBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;

      const pointSchema = {
        type: Type.OBJECT,
        properties: {
          x: {
            type: Type.NUMBER,
            description: 'Normalized horizontal X coordinate from 0.0 (left edge) to 1.0 (right edge).',
          },
          y: {
            type: Type.NUMBER,
            description: 'Normalized vertical Y coordinate from 0.0 (top edge) to 1.0 (bottom edge).',
          },
        },
        required: ['x', 'y'],
      };

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: typeof mimeType === 'string' ? mimeType : 'image/jpeg',
                data: cleanedBase64,
              },
            },
            {
              text: [
                'Detect the exact 4 outer corners of the primary physical document, paper sheet, receipt, book page, or ID card in this photograph.',
                'CRITICAL: Tightly follow ONLY the physical edges of the paper or card itself. Completely exclude any surrounding desk, table, floor, fingers, or background outside the paper/card.',
                'If the paper/card fills the entire image frame cleanly, return tight inset corners near (0.01,0.01) to (0.99,0.99).',
                'Return normalized coordinates in [0.0, 1.0] for topLeft, topRight, bottomRight, bottomLeft.',
              ].join(' '),
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              topLeft: pointSchema,
              topRight: pointSchema,
              bottomRight: pointSchema,
              bottomLeft: pointSchema,
              foundDocument: {
                type: Type.BOOLEAN,
                description: 'True if a document, paper, receipt, or card border was detected.',
              },
            },
            required: ['topLeft', 'topRight', 'bottomRight', 'bottomLeft', 'foundDocument'],
          },
          systemInstruction:
            'You are a precision computer-vision document edge locator. Return exact normalized quadrilateral corner coordinates hugging only the document border.',
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        topLeft?: { x: number; y: number };
        topRight?: { x: number; y: number };
        bottomRight?: { x: number; y: number };
        bottomLeft?: { x: number; y: number };
        foundDocument?: boolean;
      };

      if (
        !parsed.topLeft ||
        !parsed.topRight ||
        !parsed.bottomRight ||
        !parsed.bottomLeft
      ) {
        res.status(422).json({ error: 'INVALID_EDGES', message: 'Could not resolve 4 corners.' });
        return;
      }

      res.json({
        topLeft: parsed.topLeft,
        topRight: parsed.topRight,
        bottomRight: parsed.bottomRight,
        bottomLeft: parsed.bottomLeft,
        foundDocument: parsed.foundDocument !== false,
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Edge detection failed.';
      res.status(500).json({ error: 'EDGE_DETECT_FAILED', message });
    }
  });

  app.post('/api/translate', async (req: Request, res: Response) => {
    try {
      const { text, targetLang = 'en' } = req.body ?? {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'MISSING_TEXT', message: 'Text is required for translation.' });
        return;
      }

      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message: 'GEMINI_API_KEY is not configured in server secrets.',
        });
        return;
      }

      const langNames: Record<string, string> = {
        ar: 'Arabic',
        en: 'English',
        fr: 'French',
        de: 'German',
        es: 'Spanish',
        tr: 'Turkish',
      };
      const targetName = langNames[String(targetLang)] || 'English';

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [
          `Translate the following extracted document text accurately into ${targetName}.`,
          'Preserve line breaks, paragraphs, headings, bullet items, and numbers naturally.',
          'Return ONLY the translated text without commentary or markdown fences.',
          '',
          text.slice(0, 24000),
        ].join('\n'),
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'You are a professional bilingual document translator. Output only the clean faithful translation.',
        },
      });

      res.json({ translatedText: (response.text ?? '').trim() });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Translation failed.';
      res.status(500).json({ error: 'TRANSLATE_FAILED', message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const viteClientShim = `
const sheetsMap = new Map();
const linkSheetsMap = new Map();
if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}
let lastInsertedStyle;
export function updateStyle(id, content) {
  if (linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  if (linkSheetsMap.has(id)) {
    document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id="' + CSS.escape(id) + '"]').forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url, queryToInject) {
  if (url[0] !== '.' && url[0] !== '/') return url;
  const pathname = url.replace(/[?#].*$/, '');
  const parsed = new URL(url, 'http://vite.dev');
  return pathname + '?' + queryToInject + (parsed.search ? '&' + parsed.search.slice(1) : '') + (parsed.hash || '');
}
export class ErrorOverlay {
  constructor() {}
  close() {}
}
`;
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(viteClientShim);
    });

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js') ||
            filePath.endsWith('manifest.webmanifest') ||
            filePath.endsWith('index.html')
          ) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Al-Idrisi Scan server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
