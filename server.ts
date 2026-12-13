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
  const firebaseAuthTarget = 'https://iscan-517510.firebaseapp.com';
  const staticAuthAssetCache = new Map<
    string,
    { status: number; contentType: string; body: Buffer; cachedAt: number }
  >();

  let cachedFirebaseConfig: Record<string, unknown> = {
    projectId: 'iscan-517510',
    appId: '1:206730012940:web:81c753bf8bebae61170129',
    authDomain: 'iscan-517510.firebaseapp.com',
  };
  try {
    const cfgPath = path.resolve(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      cachedFirebaseConfig = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as Record<
        string,
        unknown
      >;
    }
  } catch {
    // keep default config fallback
  }

  // Serve /__/firebase/init.json directly so Firebase Auth handler.js receives 200 JSON immediately
  app.get('/__/firebase/init.json', (req: Request, res: Response) => {
    const hostHeader =
      (typeof req.headers['x-forwarded-host'] === 'string' && req.headers['x-forwarded-host']) ||
      (typeof req.headers.host === 'string' && req.headers.host) ||
      String(cachedFirebaseConfig.authDomain || 'iscan-517510.firebaseapp.com');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      ...cachedFirebaseConfig,
      authDomain: hostHeader,
    });
  });

  // Same-origin reverse proxy for Firebase Auth redirect handler & iframe (/__/auth/*, /__/firebase/*)
  // Prevents Chrome/Safari third-party storage partitioning from dropping getRedirectResult(auth).
  app.use(['/__/auth', '/__/firebase'], async (req: Request, res: Response) => {
    try {
      const reqPath = req.path || '';
      const isCacheableHelperAsset =
        req.method === 'GET' &&
        /^\/__\/auth\/(experiments\.js|handler\.js|iframe\.js)$/.test(req.originalUrl.split('?')[0]);

      if (isCacheableHelperAsset) {
        const hit = staticAuthAssetCache.get(reqPath);
        if (hit && Date.now() - hit.cachedAt < 10 * 60 * 1000) {
          res.status(hit.status);
          res.setHeader('Content-Type', hit.contentType);
          res.setHeader('Cache-Control', 'public, max-age=600');
          res.send(hit.body);
          return;
        }
      }

      const targetUrl = `${firebaseAuthTarget}${req.originalUrl}`;
      const forwardHeaders: Record<string, string> = {
        host: 'iscan-517510.firebaseapp.com',
      };
      for (const key of ['accept', 'accept-language', 'content-type', 'cookie', 'user-agent']) {
        const val = req.headers[key];
        if (typeof val === 'string' && val) {
          forwardHeaders[key] = val;
        }
      }

      let rawBody: Buffer | undefined;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks: Buffer[] = [];
        for await (const chunk of req) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        if (chunks.length > 0) {
          rawBody = Buffer.concat(chunks);
        }
      }

      const upstream = await fetch(targetUrl, {
        method: req.method,
        headers: forwardHeaders,
        body: rawBody ? new Uint8Array(rawBody) : undefined,
        redirect: 'manual',
      });

      res.status(upstream.status);

      const setCookies =
        typeof upstream.headers.getSetCookie === 'function'
          ? upstream.headers.getSetCookie()
          : [];
      if (setCookies.length > 0) {
        res.setHeader(
          'set-cookie',
          setCookies.map((c) => c.replace(/;\s*Domain=[^;]+/gi, ''))
        );
      }

      const contentType = upstream.headers.get('content-type');
      if (contentType) {
        res.setHeader('Content-Type', contentType);
      }
      const location = upstream.headers.get('location');
      if (location) {
        res.setHeader(
          'Location',
          location.startsWith(firebaseAuthTarget)
            ? location.slice(firebaseAuthTarget.length) || '/'
            : location
        );
      }
      res.setHeader(
        'Cache-Control',
        isCacheableHelperAsset ? 'public, max-age=600' : 'no-store, no-cache, must-revalidate'
      );

      const bodyBuf = Buffer.from(await upstream.arrayBuffer());
      if (isCacheableHelperAsset && upstream.status === 200 && contentType) {
        staticAuthAssetCache.set(reqPath, {
          status: upstream.status,
          contentType,
          body: bodyBuf,
          cachedAt: Date.now(),
        });
      }
      res.send(bodyBuf);
    } catch (err) {
      console.error('Firebase Auth proxy error:', err);
      res.status(502).send('Bad Gateway');
    }
  });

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
      const rawVersion = String(pkg.version || '1.7.11').replace(/^v/, '');
      res.json({
        version: `v${rawVersion}`,
        rawVersion,
        appName: 'الإدريسي سكان',
        serverTime: new Date().toISOString(),
      });
    } catch {
      res.json({
        version: 'v1.7.11',
        rawVersion: '1.7.11',
        appName: 'الإدريسي سكان',
        serverTime: new Date().toISOString(),
      });
    }
  });

  async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err: unknown) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient =
          /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE|ECONNRESET|ETIMEDOUT|fetch failed/i.test(
            msg
          );
        if (!isTransient || attempt === maxRetries) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 700 * Math.pow(2, attempt)));
      }
    }
    throw lastError;
  }

  function stripCodeFences(raw: string): string {
    return raw
      .replace(/^```(?:csv|tsv|markdown|md|json|txt)?\r?\n?/i, '')
      .replace(/\r?\n?```\s*$/i, '')
      .trim();
  }

  function toCsvString(rows: string[][]): string {
    return rows
      .map((row) =>
        row
          .map((cell) => {
            const val = String(cell ?? '').trim();
            if (/[",\n\r]/.test(val)) {
              return `"${val.replace(/"/g, '""')}"`;
            }
            return val;
          })
          .join(',')
      )
      .join('\n');
  }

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
      const safeMime = typeof mimeType === 'string' && mimeType ? mimeType : 'image/jpeg';

      const langInstruction =
        languageHint === 'ar'
          ? 'The document is primarily in Arabic (may contain English numbers, brands, or technical codes).'
          : languageHint === 'en'
            ? 'The document is primarily in English.'
            : 'The document may contain Arabic, English, or both languages mixed.';

      if (outputFormat === 'csv') {
        const tablePrompt = [
          'Extract every table, invoice, receipt, bank statement, price list, or key-value schedule from this scanned image into structured rows and columns for Excel.',
          langInstruction,
          'Rules:',
          '1. Identify column headers accurately (e.g., البيان, الكمية, السعر, الإجمالي or Item, Qty, Unit Price, Total). If the document is key-value fields without explicit table headers, use headers like ["الحقل", "القيمة"] (or ["Field", "Value"] for English).',
          '2. Every row inside `rows` MUST have the exact same number of columns as `headers`. Keep empty cells as "" rather than shifting columns left/right.',
          '3. Keep Arabic words, Western/Arabic numbers, dates, phone numbers, and totals 100% faithful to the image without inventing missing values.',
          '4. Preserve logical visual column order for Excel (left-to-right columns as they appear in the table, or right-to-left Arabic logical order consistently).',
          '5. Include a short descriptive `sheetTitle` (max 28 characters).',
        ].join('\n');

        const response = await callWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: {
              parts: [
                { inlineData: { mimeType: safeMime, data: cleanedBase64 } },
                { text: tablePrompt },
              ],
            },
            config: {
              thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  sheetTitle: {
                    type: Type.STRING,
                    description: 'Short descriptive worksheet title under 28 characters.',
                  },
                  headers: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Column header names.',
                  },
                  rows: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    description: 'Data rows matching the header column count.',
                  },
                },
                required: ['sheetTitle', 'headers', 'rows'],
              },
              systemInstruction:
                'You are a high-precision bilingual Arabic and English document-to-Excel table extraction engine. Extract every cell accurately with strict column alignment.',
            },
          })
        );

        const rawText = stripCodeFences(response.text ?? '');
        let allRows: string[][] = [];
        let sheetTitle = 'Al-Idrisi Data';

        try {
          const parsed = JSON.parse(rawText) as {
            sheetTitle?: string;
            headers?: string[];
            rows?: string[][];
          };
          if (parsed.sheetTitle && typeof parsed.sheetTitle === 'string') {
            sheetTitle = parsed.sheetTitle.trim().slice(0, 31) || 'Al-Idrisi Data';
          }
          const headers = Array.isArray(parsed.headers)
            ? parsed.headers.map((h) => String(h ?? '').trim())
            : [];
          const bodyRows = Array.isArray(parsed.rows)
            ? parsed.rows
                .filter((r) => Array.isArray(r))
                .map((r) => r.map((c) => String(c ?? '').trim()))
                .filter((r) => r.some((c) => c.length > 0))
            : [];

          const colCount = Math.max(
            headers.length,
            ...bodyRows.map((r) => r.length),
            0
          );
          if (colCount > 0) {
            const padRow = (r: string[]) =>
              Array.from({ length: colCount }, (_, i) => r[i] ?? '');
            if (headers.some((h) => h.length > 0)) {
              allRows.push(padRow(headers));
            }
            for (const r of bodyRows) {
              allRows.push(padRow(r));
            }
          }
        } catch {
          // Fallback: treat rawText as CSV/lines if JSON parse failed
          const fallbackLines = rawText
            .split(/\r?\n/)
            .map((l) => l.trim())
            .filter(Boolean);
          allRows = fallbackLines.map((l) => l.split(',').map((c) => c.trim()));
        }

        const csvText = allRows.length > 0 ? toCsvString(allRows) : rawText;
        res.json({ text: csvText, rows: allRows, sheetTitle });
        return;
      }

      const wordPrompt = [
        'Extract ALL readable text accurately from this scanned document, contract, book page, form, invoice, or ID card image for export to Microsoft Word.',
        langInstruction,
        'Formatting & Fidelity Rules:',
        '1. Preserve exact natural reading order (for Arabic, strict right-to-left word order; handle multi-column layouts column-by-column in logical order).',
        '2. Use clean Markdown syntax ONLY for clear structural elements so Word formatting can be rebuilt faithfully:',
        '   - Main document title: "# Title"',
        '   - Section headings / articles (e.g. البند الأول): "## Heading"',
        '   - Bullet lists: "- item" and numbered lists: "1. item"',
        '   - Any embedded tables in the page: clean GitHub Markdown pipe tables (| col 1 | col 2 | with | --- | --- | divider row).',
        '3. Keep key-value fields clean (e.g., "الاسم: ..."), preserve numbers, dates, currency symbols, email addresses, and bilingual English/Arabic terms with 100% precision.',
        '4. Do NOT wrap the response in ```markdown code fences, and do NOT add explanations or commentary.',
      ].join('\n');

      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: {
            parts: [
              { inlineData: { mimeType: safeMime, data: cleanedBase64 } },
              { text: wordPrompt },
            ],
          },
          config: {
            thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
            systemInstruction:
              'You are a high-precision bilingual Arabic and English OCR document reconstruction engine. Output only the exact extracted text faithfully with clean structural headings, lists, and Markdown pipe tables where tables exist.',
          },
        })
      );

      const extractedText = stripCodeFences(response.text ?? '');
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

    app.use((req: Request, res: Response, next) => {
      if (!req.path.startsWith('/api/')) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.setHeader('Pragma', 'no-cache');
      }
      next();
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
