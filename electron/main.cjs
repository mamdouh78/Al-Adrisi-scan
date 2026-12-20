const { app, BrowserWindow, session, shell, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const https = require('https');
const { spawn } = require('child_process');
const express = require('express');
const dotenv = require('dotenv');

let mainWindow = null;
let localServer = null;
let desktopUpdateStatus = { state: 'idle', progress: 0, error: '' };
let desktopUpdateStartedAt = 0;

function isValidWindowsPeFile(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size < 1024 * 1024) return false;
    const fd = fs.openSync(filePath, 'r');
    const header = Buffer.alloc(2);
    const bytesRead = fs.readSync(fd, header, 0, 2, 0);
    fs.closeSync(fd);
    return bytesRead === 2 && header[0] === 0x4d && header[1] === 0x5a; // 'MZ'
  } catch {
    return false;
  }
}

function isAllowedUpdateDownloadUrl(rawUrl) {
  try {
    const parsed = new URL(String(rawUrl || '').trim());
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'github.com' ||
      host.endsWith('.github.com') ||
      host === 'objects.githubusercontent.com' ||
      host.endsWith('.githubusercontent.com')
    );
  } catch {
    return false;
  }
}

function downloadFileWithRedirects(targetUrl, destPath, onProgress, redirectsLeft = 8) {
  return new Promise((resolve, reject) => {
    if (!isAllowedUpdateDownloadUrl(targetUrl)) {
      reject(new Error('UNTRUSTED_UPDATE_URL'));
      return;
    }
    const req = https.get(
      targetUrl,
      {
        headers: {
          'User-Agent': 'iSCAN-Desktop-Updater/1.0',
          'Cache-Control': 'no-cache, no-store',
        },
      },
      (response) => {
        const status = response.statusCode || 0;
        if (
          status >= 300 &&
          status < 400 &&
          response.headers.location &&
          redirectsLeft > 0
        ) {
          response.resume();
          const nextUrl = new URL(response.headers.location, targetUrl).toString();
          downloadFileWithRedirects(nextUrl, destPath, onProgress, redirectsLeft - 1)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (status < 200 || status >= 300) {
          response.resume();
          reject(new Error(`HTTP_${status}`));
          return;
        }

        const totalBytes = Number(response.headers['content-length'] || 0);
        let receivedBytes = 0;
        let settled = false;
        const out = fs.createWriteStream(destPath);

        const fail = (err) => {
          if (settled) return;
          settled = true;
          response.destroy();
          out.destroy();
          fs.unlink(destPath, () => {});
          reject(err);
        };

        response.on('data', (chunk) => {
          receivedBytes += chunk.length;
          if (totalBytes > 0) {
            const pct = Math.min(99, Math.round((receivedBytes * 100) / totalBytes));
            onProgress(pct);
          }
        });

        response.on('error', fail);
        response.pipe(out);

        out.on('finish', () => {
          out.close(() => {
            if (settled) return;
            settled = true;
            onProgress(100);
            resolve(destPath);
          });
        });

        out.on('error', fail);
      }
    );

    req.setTimeout(30000, () => {
      req.destroy(new Error('DOWNLOAD_TIMEOUT'));
    });

    req.on('error', (err) => {
      fs.unlink(destPath, () => {});
      reject(err);
    });
  });
}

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
      const rawVersion = String(pkg.version || '1.7.19').replace(/^v/, '');
      res.json({
        version: `v${rawVersion}`,
        rawVersion,
        appName: 'الإدريسي سكان',
        desktop: true,
        serverTime: new Date().toISOString(),
      });
    } catch {
      res.json({
        version: 'v1.7.19',
        rawVersion: '1.7.19',
        appName: 'الإدريسي سكان',
        desktop: true,
        serverTime: new Date().toISOString(),
      });
    }
  });

  expressApp.get('/api/desktop/update-status', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json(desktopUpdateStatus);
  });

  expressApp.post('/api/desktop/download-and-install-update', (req, res) => {
    const downloadUrl = String(req.body?.downloadUrl || '').trim();
    if (!isAllowedUpdateDownloadUrl(downloadUrl)) {
      res.status(400).json({ ok: false, error: 'INVALID_UPDATE_URL' });
      return;
    }
    const isActive =
      (desktopUpdateStatus.state === 'downloading' || desktopUpdateStatus.state === 'installing') &&
      Date.now() - desktopUpdateStartedAt < 5 * 60 * 1000;
    if (isActive) {
      res.json({ ok: true, status: desktopUpdateStatus });
      return;
    }

    const installerPath = path.join(app.getPath('temp'), `iSCAN-Setup-Update-${Date.now()}.exe`);
    desktopUpdateStartedAt = Date.now();
    desktopUpdateStatus = { state: 'downloading', progress: 0, error: '' };
    res.json({ ok: true, status: desktopUpdateStatus });

    downloadFileWithRedirects(downloadUrl, installerPath, (pct) => {
      desktopUpdateStatus = { state: 'downloading', progress: pct, error: '' };
    })
      .then(() => {
        if (!isValidWindowsPeFile(installerPath)) {
          fs.unlink(installerPath, () => {});
          throw new Error('INVALID_INSTALLER_FILE');
        }
        desktopUpdateStatus = { state: 'installing', progress: 100, error: '' };
        if (process.platform === 'win32') {
          const safePath = installerPath.replace(/"/g, '');
          // Use ping loopback delay instead of `timeout /t`, which fails immediately when stdin is redirected
          const child = spawn(
            'cmd.exe',
            ['/d', '/s', '/c', `ping -n 4 127.0.0.1 >nul & start "" "${safePath}"`],
            {
              detached: true,
              stdio: 'ignore',
              windowsHide: true,
              windowsVerbatimArguments: false,
            }
          );
          child.on('error', () => {
            void shell.openPath(installerPath);
          });
          child.unref();
        } else {
          void shell.openPath(installerPath);
        }
        setTimeout(() => {
          app.quit();
        }, 800);
      })
      .catch((err) => {
        desktopUpdateStatus = {
          state: 'error',
          progress: 0,
          error: err instanceof Error ? err.message : 'Download failed',
        };
      });
  });

  async function callWithRetry(fn, maxRetries = 2) {
    let lastError;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        return await fn();
      } catch (err) {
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

  function stripCodeFences(raw) {
    return String(raw || '')
      .replace(/^```(?:csv|tsv|markdown|md|json|txt)?\r?\n?/i, '')
      .replace(/\r?\n?```\s*$/i, '')
      .trim();
  }

  function toCsvString(rows) {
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

      const { GoogleGenAI, ThinkingLevel, Type } = await import('@google/genai');
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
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
          '4. Preserve logical visual column order for Excel.',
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
                  sheetTitle: { type: Type.STRING },
                  headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                  rows: {
                    type: Type.ARRAY,
                    items: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                },
                required: ['sheetTitle', 'headers', 'rows'],
              },
              systemInstruction:
                'You are a high-precision bilingual Arabic and English document-to-Excel table extraction engine. Extract every cell accurately with strict column alignment.',
            },
          })
        );

        const rawText = stripCodeFences(response.text || '');
        let allRows = [];
        let sheetTitle = 'Al-Idrisi Data';

        try {
          const parsed = JSON.parse(rawText);
          if (parsed && typeof parsed.sheetTitle === 'string' && parsed.sheetTitle.trim()) {
            sheetTitle = parsed.sheetTitle.trim().slice(0, 31);
          }
          const headers = Array.isArray(parsed && parsed.headers)
            ? parsed.headers.map((h) => String(h ?? '').trim())
            : [];
          const bodyRows = Array.isArray(parsed && parsed.rows)
            ? parsed.rows
                .filter((r) => Array.isArray(r))
                .map((r) => r.map((c) => String(c ?? '').trim()))
                .filter((r) => r.some((c) => c.length > 0))
            : [];
          const colCount = Math.max(headers.length, ...bodyRows.map((r) => r.length), 0);
          if (colCount > 0) {
            const padRow = (r) => Array.from({ length: colCount }, (_, i) => r[i] ?? '');
            if (headers.some((h) => h.length > 0)) allRows.push(padRow(headers));
            for (const r of bodyRows) allRows.push(padRow(r));
          }
        } catch {
          const fallbackLines = rawText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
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
        '   - Section headings / articles: "## Heading"',
        '   - Bullet lists: "- item" and numbered lists: "1. item"',
        '   - Any embedded tables in the page: clean GitHub Markdown pipe tables (| col 1 | col 2 | with | --- | --- | divider row).',
        '3. Keep key-value fields clean, preserve numbers, dates, currency symbols, email addresses, and bilingual English/Arabic terms with 100% precision.',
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

      res.json({ text: stripCodeFences(response.text || '') });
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
  const candidateIcons = [
    path.join(__dirname, '..', 'desktop-assets', 'icon.png'),
    path.join(__dirname, '..', 'build', 'icon.png'),
    path.join(__dirname, '..', 'desktop-assets', 'icon.ico'),
    path.join(__dirname, '..', 'build', 'icon.ico'),
    path.join(app.getAppPath(), 'desktop-assets', 'icon.png'),
    path.join(app.getAppPath(), 'build', 'icon.png'),
  ];
  const iconPath = candidateIcons.find((p) => fs.existsSync(p));
  mainWindow = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 380,
    minHeight: 620,
    title: 'iSCAN | الإدريسي سكان',
    icon: iconPath,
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
      app.setAppUserModelId('com.elidrise.iscan');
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
