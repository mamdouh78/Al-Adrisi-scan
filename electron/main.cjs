const { app, BrowserWindow, session, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const express = require('express');
const dotenv = require('dotenv');

let mainWindow = null;
let localServer = null;

function loadDesktopEnv() {
  const userEnvPath = path.join(app.getPath('userData'), '.env');
  if (fs.existsSync(userEnvPath)) {
    dotenv.config({ path: userEnvPath });
  }
}

async function startEmbeddedServer() {
  const expressApp = express();
  expressApp.use(express.json({ limit: '25mb' }));

  const appPath = app.getAppPath();
  const pkgPath = fs.existsSync(path.join(appPath, 'package.json'))
    ? path.join(appPath, 'package.json')
    : path.join(__dirname, '../package.json');
  const distDir = fs.existsSync(path.join(appPath, 'dist'))
    ? path.join(appPath, 'dist')
    : path.join(__dirname, '../dist');

  expressApp.get('/api/health', (_req, res) => {
    res.json({ ok: true, desktop: true });
  });

  expressApp.get('/api/version', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf-8'));
      const rawVersion = String(pkg.version || '1.7.0').replace(/^v/, '');
      res.json({
        version: `v${rawVersion}`,
        rawVersion,
        appName: 'الإدريسي سكان',
        desktop: true,
        serverTime: new Date().toISOString(),
      });
    } catch {
      res.json({
        version: 'v1.7.0',
        rawVersion: '1.7.0',
        appName: 'الإدريسي سكان',
        desktop: true,
        serverTime: new Date().toISOString(),
      });
    }
  });

  expressApp.post('/api/ocr', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message: 'GEMINI_API_KEY is not configured locally. Set Cloud OCR Server URL in Settings.',
        });
        return;
      }

      const {
        imageBase64,
        mimeType = 'image/jpeg',
        languageHint = 'auto',
        outputFormat = 'text',
      } = req.body || {};

      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'MISSING_IMAGE', message: 'Image data is required.' });
        return;
      }

      const { GoogleGenAI, ThinkingLevel } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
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

      res.json({ text: (response.text || '').trim() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OCR processing failed.';
      res.status(500).json({ error: 'OCR_FAILED', message });
    }
  });

  expressApp.post('/api/detect-edges', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message: 'GEMINI_API_KEY is not configured locally.',
        });
        return;
      }

      const { imageBase64, mimeType = 'image/jpeg' } = req.body || {};
      if (!imageBase64 || typeof imageBase64 !== 'string') {
        res.status(400).json({ error: 'MISSING_IMAGE', message: 'Image data is required.' });
        return;
      }

      const { GoogleGenAI, ThinkingLevel, Type } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const cleanedBase64 = imageBase64.includes(',')
        ? imageBase64.split(',')[1]
        : imageBase64;

      const pointSchema = {
        type: Type.OBJECT,
        properties: {
          x: { type: Type.NUMBER },
          y: { type: Type.NUMBER },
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
              foundDocument: { type: Type.BOOLEAN },
            },
            required: ['topLeft', 'topRight', 'bottomRight', 'bottomLeft', 'foundDocument'],
          },
          systemInstruction:
            'You are a precision computer-vision document edge locator. Return exact normalized quadrilateral corner coordinates hugging only the document border.',
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());
      if (!parsed.topLeft || !parsed.topRight || !parsed.bottomRight || !parsed.bottomLeft) {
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
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Edge detection failed.';
      res.status(500).json({ error: 'EDGE_DETECT_FAILED', message });
    }
  });

  expressApp.post('/api/translate', async (req, res) => {
    try {
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
        res.status(503).json({
          error: 'API_KEY_NOT_CONFIGURED',
          message: 'GEMINI_API_KEY is not configured locally.',
        });
        return;
      }

      const { text, targetLang = 'en' } = req.body || {};
      if (!text || typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'MISSING_TEXT', message: 'Text is required.' });
        return;
      }

      const { GoogleGenAI, ThinkingLevel } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const langNames = {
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
          'Preserve line breaks, paragraphs, headings, and numbers naturally.',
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

      res.json({ translatedText: (response.text || '').trim() });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Translation failed.';
      res.status(500).json({ error: 'TRANSLATE_FAILED', message });
    }
  });

  expressApp.use(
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
  expressApp.get('*', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.sendFile(path.join(distDir, 'index.html'));
  });

  return new Promise((resolve, reject) => {
    const bindPort = (portToTry, allowFallback) => {
      const server = expressApp.listen(portToTry, 'localhost', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          localServer = server;
          resolve(`http://localhost:${addr.port}`);
        } else {
          reject(new Error('Failed to bind local desktop server port'));
        }
      });
      server.once('error', (err) => {
        if (allowFallback && err && err.code === 'EADDRINUSE') {
          bindPort(0, false);
        } else {
          reject(err);
        }
      });
    };
    bindPort(18421, true);
  });
}

function isAuthOrInternalPopupUrl(rawUrl) {
  if (!rawUrl || rawUrl === 'about:blank' || rawUrl.startsWith('about:')) {
    return true;
  }
  try {
    const parsed = new URL(rawUrl);
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    if (parsed.protocol === 'https:') {
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'accounts.google.com' ||
        host === 'apis.google.com' ||
        host === 'accounts.youtube.com' ||
        host.endsWith('.firebaseapp.com') ||
        host.endsWith('.web.app')
      ) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

function createMainWindow(startUrl) {
  const iconPath = path.join(__dirname, '..', 'desktop-assets', 'icon.png');
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 380,
    minHeight: 620,
    title: 'الإدريسي سكان | Al-Idrisi Scan',
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    autoHideMenuBar: true,
    backgroundColor: '#f8fafc',
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  Menu.setApplicationMenu(null);

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    console.error('Electron failed to load URL:', validatedURL, errorCode, errorDescription);
  });

  mainWindow.webContents.on('console-message', (_event, _level, message, line, sourceId) => {
    console.log(`[Renderer] ${message} (${sourceId}:${line})`);
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAuthOrInternalPopupUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          autoHideMenuBar: true,
          backgroundColor: '#ffffff',
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: false,
          },
        },
      };
    }
    shell.openExternal(url);
    return { action: 'deny' };
  });

  mainWindow.webContents.on('did-create-window', (childWindow) => {
    childWindow.setMenuBarVisibility(false);
    childWindow.webContents.setWindowOpenHandler(({ url }) => {
      if (isAuthOrInternalPopupUrl(url)) {
        return { action: 'allow' };
      }
      shell.openExternal(url);
      return { action: 'deny' };
    });
  });

  mainWindow.loadURL(startUrl);
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.alidrisi.scan');
    }
    loadDesktopEnv();

    // Strip Electron/App tokens from User-Agent so Google OAuth never blocks sign-in popups
    const cleanUserAgent = session.defaultSession
      .getUserAgent()
      .replace(/\sElectron\/[^\s]+/gi, '')
      .replace(/\sAl-Idrisi[^\s]*/gi, '');
    session.defaultSession.setUserAgent(cleanUserAgent);

    session.defaultSession.setPermissionRequestHandler(
      (_webContents, permission, callback) => {
        const allowed = new Set([
          'media',
          'mediaKeySystem',
          'clipboard-read',
          'clipboard-sanitized-write',
        ]);
        callback(allowed.has(permission));
      }
    );

    const serverUrl = await startEmbeddedServer();
    createMainWindow(serverUrl);
  });

  app.on('window-all-closed', () => {
    if (localServer) {
      try {
        localServer.close();
      } catch {
        // ignore close errors
      }
    }
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
