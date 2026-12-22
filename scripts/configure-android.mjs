import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const androidDir = path.join(rootDir, 'android');

if (!fs.existsSync(androidDir)) {
  console.error('android/ directory does not exist yet. Run "npx cap add android" first.');
  process.exit(1);
}

const rootGoogleServices = path.join(rootDir, 'google-services.json');
const targetGoogleServices = path.join(androidDir, 'app', 'google-services.json');
if (fs.existsSync(rootGoogleServices)) {
  fs.copyFileSync(rootGoogleServices, targetGoogleServices);
  console.log('Copied google-services.json to android/app/');
}

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
const rawVersion = String(pkg.version || '1.7.5').replace(/^v/, '');
const [maj = 1, min = 7, pat = 0] = rawVersion.split('.').map((n) => parseInt(n, 10) || 0);
const versionCode = maj * 10000 + min * 100 + pat;

// 1. Update app/build.gradle versionCode, versionName, and optional release signing
const appBuildGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appBuildGradlePath)) {
  let gradle = fs.readFileSync(appBuildGradlePath, 'utf-8');
  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
    .replace(/versionName\s+"[^"]+"/, `versionName "${rawVersion}"`);

  if (!gradle.includes('packagingOptions {')) {
    const packagingBlock = `
    packagingOptions {
        exclude 'META-INF/DEPENDENCIES'
        exclude 'META-INF/LICENSE*'
        exclude 'META-INF/NOTICE*'
    }
`;
    gradle = gradle.replace(/defaultConfig\s*\{/, `${packagingBlock}\n    defaultConfig {`);
  }

  gradle = gradle.replace(/\bminifyEnabled\s+false\b/g, 'minifyEnabled true');

  if (!gradle.includes('shrinkResources')) {
    gradle = gradle.replace(
      /\bminifyEnabled\s+true\b/,
      'minifyEnabled true\n            shrinkResources true'
    );
  }

  if (!gradle.includes('ANDROID_KEYSTORE_PATH')) {
    const signingBlock = `
    signingConfigs {
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASS")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASS")
            }
        }
    }
    buildTypes {
        release {
            signingConfig System.getenv("ANDROID_KEYSTORE_PATH") ? signingConfigs.release : signingConfigs.debug`;
    gradle = gradle.replace(/buildTypes\s*\{\s*release\s*\{/, signingBlock);
  }

  fs.writeFileSync(appBuildGradlePath, gradle, 'utf-8');
  console.log(
    `Updated app/build.gradle -> versionName=${rawVersion}, versionCode=${versionCode} (upgrade-ready)`
  );
}

// 1b. Ensure ProGuard keeps JavascriptInterface native bridge and Capacitor classes
const proguardPath = path.join(androidDir, 'app', 'proguard-rules.pro');
const requiredProguard = `
# Keep Al-Idrisi Scan / iSCAN native Android WebView bridge & Capacitor runtime
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes JavascriptInterface,*Annotation*
-keep class com.elidrise.iscan.** { *; }
-keep class com.getcapacitor.** { *; }
`;
if (fs.existsSync(proguardPath)) {
  const existingProguard = fs.readFileSync(proguardPath, 'utf-8');
  if (!existingProguard.includes('com.elidrise.iscan')) {
    fs.writeFileSync(proguardPath, `${existingProguard.trim()}\n${requiredProguard}`, 'utf-8');
  }
} else {
  fs.writeFileSync(proguardPath, requiredProguard.trimStart(), 'utf-8');
}

// 2. Update strings.xml with I-Scan app name
const stringsPath = path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
if (fs.existsSync(stringsPath)) {
  let stringsXml = fs.readFileSync(stringsPath, 'utf-8');
  if (/<string name="app_name">[^<]*<\/string>/.test(stringsXml)) {
    stringsXml = stringsXml.replace(
      /<string name="app_name">[^<]*<\/string>/,
      '<string name="app_name">I-Scan</string>'
    );
  } else {
    stringsXml = stringsXml.replace(
      '</resources>',
      '    <string name="app_name">I-Scan</string>\n</resources>'
    );
  }
  if (/<string name="title_activity_main">[^<]*<\/string>/.test(stringsXml)) {
    stringsXml = stringsXml.replace(
      /<string name="title_activity_main">[^<]*<\/string>/,
      '<string name="title_activity_main">I-Scan</string>'
    );
  } else {
    stringsXml = stringsXml.replace(
      '</resources>',
      '    <string name="title_activity_main">I-Scan</string>\n</resources>'
    );
  }
  fs.writeFileSync(stringsPath, stringsXml, 'utf-8');
  console.log('Updated strings.xml with app name I-Scan');
}

// 3. Update adaptive icon background color to brand dark navy (#112236)
const icBgPath = path.join(
  androidDir,
  'app',
  'src',
  'main',
  'res',
  'values',
  'ic_launcher_background.xml'
);
if (fs.existsSync(icBgPath)) {
  let bgXml = fs.readFileSync(icBgPath, 'utf-8');
  bgXml = bgXml.replace(/#[0-9a-fA-F]{6}/, '#112236');
  fs.writeFileSync(icBgPath, bgXml, 'utf-8');
}

// 4. Inject Camera & Media Permissions into AndroidManifest.xml
const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
if (fs.existsSync(manifestPath)) {
  let manifest = fs.readFileSync(manifestPath, 'utf-8');

  if (!manifest.includes('android:usesCleartextTraffic')) {
    manifest = manifest.replace(
      '<application',
      '<application\n        android:usesCleartextTraffic="true"'
    );
  }

  // Ensure Android installer and launcher display @string/app_name ("I-Scan") instead of package name
  manifest = manifest.replace(/<application\b([^>]*)>/, (full, attrs) => {
    if (/android:label\s*=/.test(attrs)) {
      return full.replace(/android:label\s*=\s*"[^"]*"/, 'android:label="@string/app_name"');
    }
    return `<application\n        android:label="@string/app_name"${attrs}>`;
  });
  manifest = manifest.replace(/<activity\b([^>]*MainActivity[^>]*)>/, (full, attrs) => {
    if (/android:label\s*=/.test(attrs)) {
      return full.replace(
        /android:label\s*=\s*"[^"]*"/,
        'android:label="@string/title_activity_main"'
      );
    }
    return `<activity\n            android:label="@string/title_activity_main"${attrs}>`;
  });

  const requiredPermissions = [
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.FLASHLIGHT" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.flash" android:required="false" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
    '<uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />',
  ];

  const missing = requiredPermissions.filter((perm) => !manifest.includes(perm));
  if (missing.length > 0) {
    manifest = manifest.replace(
      '</manifest>',
      `    ${missing.join('\n    ')}\n</manifest>`
    );
  }

  if (!manifest.includes('android:scheme="alidrisiscan"')) {
    const deepLinkFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="alidrisiscan" android:host="auth-callback" />
            </intent-filter>`;
    manifest = manifest.replace(
      /(<activity[\s\S]*?MainActivity[\s\S]*?)(<\/activity>)/,
      `$1${deepLinkFilter}\n        $2`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf-8');
  console.log('Configured AndroidManifest.xml camera, storage, update & deep-link permissions');
}

// 4a. Ensure FileProvider paths cover cache, internal files, and external dirs for native share/print
const xmlDir = path.join(androidDir, 'app', 'src', 'main', 'res', 'xml');
fs.mkdirSync(xmlDir, { recursive: true });
const filePathsXml = `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <external-path name="my_images" path="." />
    <external-files-path name="my_external_files" path="." />
    <external-cache-path name="my_external_cache" path="." />
    <cache-path name="my_cache_images" path="." />
    <files-path name="my_internal_files" path="." />
</paths>
`;
fs.writeFileSync(path.join(xmlDir, 'file_paths.xml'), filePathsXml, 'utf-8');
console.log('Configured res/xml/file_paths.xml for Android FileProvider sharing');

// 4b. Configure MainActivity.java with Native Print, FileProvider Share, Downloads Save, External URL Opener, Safe Area Insets & Google Auth popups
const mainActivityDir = path.join(
  androidDir,
  'app',
  'src',
  'main',
  'java',
  'com',
  'elidrise',
  'iscan'
);
fs.mkdirSync(mainActivityDir, { recursive: true });
const mainActivityPath = path.join(mainActivityDir, 'MainActivity.java');
const mainActivityJava = `package com.elidrise.iscan;

import android.app.Dialog;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.MediaScannerConnection;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.MediaStore;
import android.provider.Settings;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Locale;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private WebView activePrintWebView = null;
    private Dialog activeAuthDialog = null;
    private volatile String pendingDeepLinkAuthUrl = null;
    private volatile String apkUpdateState = "idle";
    private volatile int apkUpdateProgress = 0;
    private volatile String apkUpdateError = "";
    private volatile long apkUpdateStartedAt = 0L;
    private volatile File pendingInstallApkFile = null;
    private volatile boolean nativeTorchOn = false;
    private String cachedTorchCameraId = null;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private static void cleanWebViewUserAgent(WebSettings settings) {
        String ua = settings.getUserAgentString();
        if (ua != null) {
            String cleaned = ua
                .replaceAll(";\\\\s*wv\\\\)", ")")
                .replaceAll("\\\\bwv\\\\b", "")
                .replaceAll("Version/\\\\S+\\\\s*", "")
                .replaceAll("\\\\s{2,}", " ")
                .trim();
            settings.setUserAgentString(cleaned);
        }
    }

    private static void stripRequestedWithHeader(WebSettings settings) {
        try {
            Class<?> wvfClass = Class.forName("androidx.webkit.WebViewFeature");
            java.lang.reflect.Method isSupported = wvfClass.getMethod("isFeatureSupported", String.class);
            Object supported = isSupported.invoke(null, "REQUESTED_WITH_HEADER_ALLOW_LIST");
            if (Boolean.TRUE.equals(supported)) {
                Class<?> wscClass = Class.forName("androidx.webkit.WebSettingsCompat");
                java.lang.reflect.Method setAllowList = wscClass.getMethod(
                    "setRequestedWithHeaderOriginAllowList",
                    WebSettings.class,
                    java.util.Set.class
                );
                setAllowList.invoke(null, settings, java.util.Collections.emptySet());
            }
        } catch (Throwable ignored) {
        }
    }

    private static boolean isAuthOrInternalUrl(Uri uri) {
        if (uri == null) {
            return true;
        }
        String scheme = uri.getScheme();
        if ("about".equalsIgnoreCase(scheme) || "data".equalsIgnoreCase(scheme) || "blob".equalsIgnoreCase(scheme)) {
            return true;
        }
        String host = uri.getHost();
        if (host == null) {
            return false;
        }
        String lower = host.toLowerCase();
        return lower.equals("localhost")
            || lower.equals("127.0.0.1")
            || lower.equals("accounts.google.com")
            || lower.equals("myaccount.google.com")
            || lower.equals("apis.google.com")
            || lower.equals("accounts.youtube.com")
            || lower.contains(".google.")
            || lower.endsWith(".google.com")
            || lower.endsWith(".googleapis.com")
            || lower.endsWith(".googleusercontent.com")
            || lower.endsWith(".gstatic.com")
            || lower.endsWith(".pki.goog")
            || lower.endsWith(".recaptcha.net")
            || lower.endsWith(".firebaseapp.com")
            || lower.endsWith(".web.app");
    }

    private static String sanitizeFilename(String rawName) {
        String base = rawName != null ? rawName.trim() : "";
        if (base.isEmpty()) {
            base = "al-idrisi-file";
        }
        String cleaned = base.replaceAll("[\\\\\\\\/:*?\\"<>|\\\\p{Cntrl}]", "_").trim();
        return cleaned.isEmpty() ? "al-idrisi-file" : cleaned;
    }

    private static String resolveMimeType(String filename, String rawMime) {
        if (rawMime != null && !rawMime.trim().isEmpty() && !rawMime.equalsIgnoreCase("application/octet-stream")) {
            return rawMime.trim();
        }
        int dot = filename != null ? filename.lastIndexOf('.') : -1;
        if (dot >= 0 && dot < filename.length() - 1) {
            String ext = filename.substring(dot + 1).toLowerCase(Locale.ROOT);
            if ("pdf".equals(ext)) return "application/pdf";
            if ("docx".equals(ext)) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
            if ("xlsx".equals(ext)) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
            if ("pptx".equals(ext)) return "application/vnd.openxmlformats-officedocument.presentationml.presentation";
            if ("csv".equals(ext)) return "text/csv";
            if ("jpg".equals(ext) || "jpeg".equals(ext)) return "image/jpeg";
            if ("png".equals(ext)) return "image/png";
            String mapped = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
            if (mapped != null && !mapped.isEmpty()) return mapped;
        }
        return "application/octet-stream";
    }

    private static byte[] decodeBase64Payload(String rawBase64) {
        if (rawBase64 == null) {
            return new byte[0];
        }
        String clean = rawBase64.trim();
        int commaIdx = clean.indexOf(',');
        if (commaIdx >= 0 && clean.substring(0, commaIdx).contains(";base64")) {
            clean = clean.substring(commaIdx + 1);
        }
        return Base64.decode(clean, Base64.DEFAULT);
    }

    private void dismissActiveAuthDialog() {
        if (activeAuthDialog != null) {
            try {
                if (activeAuthDialog.isShowing()) {
                    activeAuthDialog.dismiss();
                }
            } catch (Exception ignored) {
            }
            activeAuthDialog = null;
        }
    }

    private void dispatchAuthUrlToWebView(final String url) {
        if (url == null || url.isEmpty()) return;
        pendingDeepLinkAuthUrl = url;
        if (this.bridge == null || this.bridge.getWebView() == null) {
            return;
        }
        final WebView wv = this.bridge.getWebView();
        runOnUiThread(() -> {
            dismissActiveAuthDialog();
            String js = "window.dispatchEvent(new CustomEvent('idrisi-native-auth',{detail:{url:"
                + JSONObject.quote(url)
                + "}}));";
            wv.evaluateJavascript(js, null);
        });
    }

    private void handleAuthIntent(Intent intent) {
        if (intent == null) return;
        Uri data = intent.getData();
        if (data != null && "alidrisiscan".equalsIgnoreCase(data.getScheme())) {
            dispatchAuthUrlToWebView(data.toString());
        }
    }

    private class AlIdrisiNativeBridge {

        @JavascriptInterface
        public void closeAuthPopup() {
            runOnUiThread(MainActivity.this::dismissActiveAuthDialog);
        }

        @JavascriptInterface
        public boolean openGoogleAuthDialog(final String authUrl) {
            if (authUrl == null || authUrl.trim().isEmpty()) {
                return false;
            }
            final String cleanUrl = authUrl.trim();
            if (!cleanUrl.startsWith("https://")) {
                return false;
            }
            runOnUiThread(() -> showGoogleAuthWebViewDialog(cleanUrl, null));
            return true;
        }

        @JavascriptInterface
        public String consumePendingAuthUrl() {
            String url = pendingDeepLinkAuthUrl;
            pendingDeepLinkAuthUrl = null;
            return url != null ? url : "";
        }

        private String findRearTorchCameraId() {
            if (cachedTorchCameraId != null) {
                return cachedTorchCameraId;
            }
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                return null;
            }
            try {
                CameraManager camMgr = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
                if (camMgr == null) return null;
                String fallbackId = null;
                for (String camId : camMgr.getCameraIdList()) {
                    CameraCharacteristics chars = camMgr.getCameraCharacteristics(camId);
                    Boolean hasFlash = chars.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
                    if (!Boolean.TRUE.equals(hasFlash)) continue;
                    Integer lens = chars.get(CameraCharacteristics.LENS_FACING);
                    if (lens != null && lens == CameraCharacteristics.LENS_FACING_BACK) {
                        cachedTorchCameraId = camId;
                        return camId;
                    }
                    if (fallbackId == null) {
                        fallbackId = camId;
                    }
                }
                cachedTorchCameraId = fallbackId;
                return fallbackId;
            } catch (Exception e) {
                return null;
            }
        }

        @JavascriptInterface
        public boolean isTorchAvailable() {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                return false;
            }
            return findRearTorchCameraId() != null;
        }

        @JavascriptInterface
        public String setTorchMode(final boolean enabled) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
                return "unsupported";
            }
            try {
                CameraManager camMgr = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
                String camId = findRearTorchCameraId();
                if (camMgr == null || camId == null) {
                    return "unsupported";
                }
                camMgr.setTorchMode(camId, enabled);
                nativeTorchOn = enabled;
                return "ok";
            } catch (CameraAccessException cae) {
                int reason = cae.getReason();
                if (reason == CameraAccessException.CAMERA_IN_USE
                    || reason == CameraAccessException.MAX_CAMERAS_IN_USE) {
                    return "in_use";
                }
                return "error:" + reason;
            } catch (Exception e) {
                return "error";
            }
        }

        @JavascriptInterface
        public boolean printHtmlDocument(final String htmlContent, final String jobName) {
            if (htmlContent == null || htmlContent.trim().isEmpty()) {
                return false;
            }
            runOnUiThread(() -> {
                try {
                    if (activePrintWebView != null) {
                        try {
                            activePrintWebView.stopLoading();
                            activePrintWebView.destroy();
                        } catch (Exception ignored) {
                        }
                        activePrintWebView = null;
                    }

                    final WebView printWv = new WebView(MainActivity.this);
                    WebSettings pSettings = printWv.getSettings();
                    pSettings.setJavaScriptEnabled(false);
                    pSettings.setAllowFileAccess(true);
                    pSettings.setBuiltInZoomControls(false);

                    final boolean[] started = new boolean[] { false };
                    printWv.setWebViewClient(new WebViewClient() {
                        @Override
                        public void onPageFinished(WebView view, String url) {
                            if (started[0]) return;
                            started[0] = true;
                            view.postDelayed(() -> {
                                try {
                                    PrintManager printManager = (PrintManager) MainActivity.this.getSystemService(Context.PRINT_SERVICE);
                                    if (printManager != null) {
                                        String safeJob = (jobName != null && !jobName.trim().isEmpty())
                                            ? jobName.trim()
                                            : "Al-Idrisi Scan";
                                        PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(safeJob);
                                        PrintAttributes attrs = new PrintAttributes.Builder()
                                            .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                            .build();
                                        printManager.print(safeJob, adapter, attrs);
                                    }
                                } catch (Exception ignored) {
                                }
                            }, 90);
                        }
                    });

                    activePrintWebView = printWv;
                    printWv.loadDataWithBaseURL("https://localhost/", htmlContent, "text/html", "UTF-8", null);
                } catch (Exception ignored) {
                }
            });
            return true;
        }

        private boolean isPackageInstalled(String packageName) {
            if (packageName == null || packageName.isEmpty()) return false;
            try {
                getPackageManager().getPackageInfo(packageName, 0);
                return true;
            } catch (PackageManager.NameNotFoundException e) {
                return false;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean shareBase64File(final String base64Data, final String filename, final String mimeType, final String title) {
            return shareBase64FileToApp(base64Data, filename, mimeType, title, "system", "");
        }

        @JavascriptInterface
        public boolean shareBase64FileToApp(
            final String base64Data,
            final String filename,
            final String mimeType,
            final String title,
            final String targetApp,
            final String extraText
        ) {
            try {
                final byte[] bytes = decodeBase64Payload(base64Data);
                if (bytes.length == 0) {
                    return false;
                }
                final String safeName = sanitizeFilename(filename);
                final String safeMime = resolveMimeType(safeName, mimeType);
                final String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : safeName;
                final String safeTarget = targetApp != null ? targetApp.trim().toLowerCase(Locale.US) : "system";
                final String safeText = extraText != null ? extraText.trim() : "";

                File sharedDir = new File(getCacheDir(), "shared");
                if (!sharedDir.exists()) {
                    sharedDir.mkdirs();
                } else {
                    File[] oldFiles = sharedDir.listFiles();
                    if (oldFiles != null) {
                        long cutoff = System.currentTimeMillis() - 86400000L;
                        for (File f : oldFiles) {
                            if (f.lastModified() < cutoff) {
                                f.delete();
                            }
                        }
                    }
                }

                File outFile = new File(sharedDir, safeName);
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    fos.write(bytes);
                    fos.flush();
                }

                final Uri contentUri = FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    outFile
                );

                runOnUiThread(() -> {
                    try {
                        Intent shareIntent = new Intent(Intent.ACTION_SEND);
                        shareIntent.setType(safeMime);
                        shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                        shareIntent.putExtra(Intent.EXTRA_SUBJECT, safeTitle);
                        if (!safeText.isEmpty()) {
                            shareIntent.putExtra(Intent.EXTRA_TEXT, safeText);
                        }
                        shareIntent.setClipData(ClipData.newRawUri(safeTitle, contentUri));
                        shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);

                        String[] candidatePackages = null;
                        if ("whatsapp".equals(safeTarget)) {
                            candidatePackages = new String[] { "com.whatsapp", "com.whatsapp.w4b" };
                        } else if ("telegram".equals(safeTarget)) {
                            candidatePackages = new String[] { "org.telegram.messenger", "org.telegram.messenger.web", "org.thunderdog.challegram" };
                        } else if ("messenger".equals(safeTarget)) {
                            candidatePackages = new String[] { "com.facebook.orca" };
                        } else if ("email".equals(safeTarget)) {
                            candidatePackages = new String[] { "com.google.android.gm" };
                        }

                        if (candidatePackages != null) {
                            for (String pkg : candidatePackages) {
                                if (isPackageInstalled(pkg)) {
                                    Intent directIntent = new Intent(shareIntent);
                                    directIntent.setPackage(pkg);
                                    try {
                                        grantUriPermission(pkg, contentUri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                                        startActivity(directIntent);
                                        return;
                                    } catch (Exception ignored) {
                                        // Fallback to next candidate or system chooser
                                    }
                                }
                            }
                        }

                        Intent chooser = Intent.createChooser(shareIntent, safeTitle);
                        chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(chooser);
                    } catch (Exception ignored) {
                    }
                });
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public String saveBase64File(final String base64Data, final String filename, final String mimeType) {
            try {
                final byte[] bytes = decodeBase64Payload(base64Data);
                if (bytes.length == 0) {
                    return "error:empty";
                }
                final String safeName = sanitizeFilename(filename);
                final String safeMime = resolveMimeType(safeName, mimeType);

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    ContentResolver resolver = getContentResolver();
                    ContentValues values = new ContentValues();
                    values.put(MediaStore.Downloads.DISPLAY_NAME, safeName);
                    values.put(MediaStore.Downloads.MIME_TYPE, safeMime);
                    values.put(
                        MediaStore.Downloads.RELATIVE_PATH,
                        Environment.DIRECTORY_DOWNLOADS + "/Al-Idrisi-Scan"
                    );
                    values.put(MediaStore.Downloads.IS_PENDING, 1);

                    Uri itemUri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                    if (itemUri != null) {
                        try (OutputStream os = resolver.openOutputStream(itemUri)) {
                            if (os != null) {
                                os.write(bytes);
                                os.flush();
                            }
                        }
                        ContentValues doneValues = new ContentValues();
                        doneValues.put(MediaStore.Downloads.IS_PENDING, 0);
                        resolver.update(itemUri, doneValues, null, null);
                        return "saved:" + safeName;
                    }
                } else {
                    File publicDownloads = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS);
                    File targetDir = new File(publicDownloads, "Al-Idrisi-Scan");
                    if (!targetDir.exists()) {
                        targetDir.mkdirs();
                    }
                    File outFile = new File(targetDir, safeName);
                    try (FileOutputStream fos = new FileOutputStream(outFile)) {
                        fos.write(bytes);
                        fos.flush();
                    }
                    MediaScannerConnection.scanFile(
                        MainActivity.this,
                        new String[] { outFile.getAbsolutePath() },
                        new String[] { safeMime },
                        null
                    );
                    return "saved:" + safeName;
                }
            } catch (Exception ignored) {
            }

            // Fallback to native Share sheet if direct Downloads save isn't permitted
            if (shareBase64File(base64Data, filename, mimeType, filename)) {
                return "shared:" + sanitizeFilename(filename);
            }
            return "error:failed";
        }

        @JavascriptInterface
        public boolean openExternalUrl(final String url) {
            if (url == null || url.trim().isEmpty()) {
                return false;
            }
            final String clean = url.trim();
            if (!clean.startsWith("https://") && !clean.startsWith("http://")) {
                return false;
            }
            runOnUiThread(() -> {
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(clean));
                    startActivity(intent);
                } catch (Exception ignored) {
                }
            });
            return true;
        }

        @JavascriptInterface
        public String getApkUpdateStatus() {
            try {
                JSONObject obj = new JSONObject();
                obj.put("state", apkUpdateState);
                obj.put("progress", apkUpdateProgress);
                obj.put("error", apkUpdateError);
                return obj.toString();
            } catch (Exception e) {
                return "{\\"state\\":\\"idle\\",\\"progress\\":0}";
            }
        }

        @JavascriptInterface
        public boolean downloadAndInstallApk(final String apkUrl) {
            if (apkUrl == null) return false;
            final String cleanUrl = apkUrl.trim();
            if (!isAllowedUpdateHost(cleanUrl)) {
                return false;
            }
            if ("downloading".equals(apkUpdateState)
                && (System.currentTimeMillis() - apkUpdateStartedAt) < 180000L) {
                return true;
            }
            apkUpdateStartedAt = System.currentTimeMillis();
            apkUpdateState = "downloading";
            apkUpdateProgress = 0;
            apkUpdateError = "";
            pendingInstallApkFile = null;

            new Thread(() -> {
                HttpURLConnection conn = null;
                File outFile = null;
                try {
                    File baseUpdateRoot = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
                    if (baseUpdateRoot == null) {
                        baseUpdateRoot = getCacheDir();
                    }
                    File updateDir = new File(baseUpdateRoot, "updates");
                    if (!updateDir.exists()) {
                        updateDir.mkdirs();
                    }
                    outFile = new File(updateDir, "iscan-update.apk");
                    if (outFile.exists()) {
                        outFile.delete();
                    }

                    String currentUrl = cleanUrl;
                    for (int hop = 0; hop < 8; hop++) {
                        if (!isAllowedUpdateHost(currentUrl)) {
                            throw new SecurityException("Untrusted update host");
                        }
                        URL urlObj = new URL(currentUrl);
                        conn = (HttpURLConnection) urlObj.openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setUseCaches(false);
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "iSCAN-Android-Updater/1.0");
                        conn.setRequestProperty("Cache-Control", "no-cache, no-store");
                        int code = conn.getResponseCode();
                        if (code >= 300 && code < 400) {
                            String location = conn.getHeaderField("Location");
                            conn.disconnect();
                            conn = null;
                            if (location == null || location.trim().isEmpty()) {
                                throw new RuntimeException("Missing redirect location");
                            }
                            currentUrl = new URL(urlObj, location).toString();
                            continue;
                        }
                        if (code < 200 || code >= 300) {
                            throw new RuntimeException("HTTP " + code);
                        }
                        break;
                    }

                    if (conn == null) {
                        throw new RuntimeException("Failed to connect");
                    }

                    long totalBytes = conn.getContentLengthLong();
                    try (InputStream in = conn.getInputStream();
                         FileOutputStream fos = new FileOutputStream(outFile)) {
                        byte[] buf = new byte[16384];
                        long received = 0;
                        int read;
                        while ((read = in.read(buf)) != -1) {
                            fos.write(buf, 0, read);
                            received += read;
                            if (totalBytes > 0) {
                                int pct = (int) Math.min(99L, (received * 100L) / totalBytes);
                                apkUpdateProgress = pct;
                            }
                        }
                        fos.flush();
                    }

                    if (outFile.length() < 512000L || !isValidApkZipHeader(outFile)) {
                        throw new RuntimeException("INVALID_APK_DOWNLOAD");
                    }

                    apkUpdateProgress = 100;
                    final File readyApk = outFile;
                    runOnUiThread(() -> launchApkInstaller(readyApk));
                } catch (Exception ex) {
                    if (outFile != null && outFile.exists()) {
                        outFile.delete();
                    }
                    apkUpdateState = "error";
                    apkUpdateProgress = 0;
                    apkUpdateError = ex.getMessage() != null ? ex.getMessage() : "Download failed";
                } finally {
                    if (conn != null) {
                        conn.disconnect();
                    }
                }
            }).start();
            return true;
        }
    }

    private static boolean isAllowedUpdateHost(String rawUrl) {
        try {
            Uri uri = Uri.parse(rawUrl);
            if (!"https".equalsIgnoreCase(uri.getScheme())) {
                return false;
            }
            String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";
            return "github.com".equals(host)
                || host.endsWith(".github.com")
                || "objects.githubusercontent.com".equals(host)
                || host.endsWith(".githubusercontent.com");
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean isValidApkZipHeader(File file) {
        try (java.io.FileInputStream fis = new java.io.FileInputStream(file)) {
            byte[] header = new byte[4];
            if (fis.read(header) != 4) return false;
            return header[0] == 0x50 && header[1] == 0x4B && header[2] == 0x03 && header[3] == 0x04;
        } catch (Exception e) {
            return false;
        }
    }

    private void grantUriPermissionToResolvers(Intent intent, Uri uri) {
        try {
            java.util.List<android.content.pm.ResolveInfo> resolvers =
                getPackageManager().queryIntentActivities(intent, 0);
            for (android.content.pm.ResolveInfo info : resolvers) {
                if (info != null && info.activityInfo != null && info.activityInfo.packageName != null) {
                    grantUriPermission(
                        info.activityInfo.packageName,
                        uri,
                        Intent.FLAG_GRANT_READ_URI_PERMISSION
                    );
                }
            }
        } catch (Exception ignored) {
        }
    }

    private void launchApkInstaller(File apkFile) {
        if (apkFile == null || !apkFile.exists()) {
            apkUpdateState = "error";
            apkUpdateError = "APK missing";
            return;
        }
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                && !getPackageManager().canRequestPackageInstalls()) {
                pendingInstallApkFile = apkFile;
                apkUpdateState = "permission-required";
                Intent permIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getPackageName())
                );
                startActivity(permIntent);
                return;
            }

            pendingInstallApkFile = null;
            apkUpdateState = "installing";
            Uri apkUri = FileProvider.getUriForFile(
                MainActivity.this,
                getPackageName() + ".fileprovider",
                apkFile
            );
            try {
                Intent installIntent = new Intent(Intent.ACTION_VIEW);
                installIntent.setDataAndType(apkUri, "application/vnd.android.package-archive");
                installIntent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | Intent.FLAG_ACTIVITY_NEW_TASK
                        | Intent.FLAG_ACTIVITY_CLEAR_TOP
                );
                installIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
                grantUriPermissionToResolvers(installIntent, apkUri);
                startActivity(installIntent);
            } catch (Exception primaryEx) {
                Intent fallbackIntent = new Intent(Intent.ACTION_INSTALL_PACKAGE);
                fallbackIntent.setData(apkUri);
                fallbackIntent.addFlags(
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                        | Intent.FLAG_ACTIVITY_NEW_TASK
                );
                fallbackIntent.putExtra(Intent.EXTRA_NOT_UNKNOWN_SOURCE, true);
                grantUriPermissionToResolvers(fallbackIntent, apkUri);
                startActivity(fallbackIntent);
            }
        } catch (Exception ex) {
            apkUpdateState = "error";
            apkUpdateError = ex.getMessage() != null ? ex.getMessage() : "Install failed";
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        if (pendingInstallApkFile != null && pendingInstallApkFile.exists()) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || getPackageManager().canRequestPackageInstalls()) {
                File fileToInstall = pendingInstallApkFile;
                pendingInstallApkFile = null;
                mainHandler.postDelayed(() -> launchApkInstaller(fileToInstall), 250);
            } else {
                apkUpdateState = "permission-required";
            }
        }
    }

    private void safeDisableNativeTorch() {
        if (!nativeTorchOn || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return;
        }
        try {
            CameraManager camMgr = (CameraManager) getSystemService(Context.CAMERA_SERVICE);
            if (camMgr != null && cachedTorchCameraId != null) {
                camMgr.setTorchMode(cachedTorchCameraId, false);
            }
        } catch (Exception ignored) {
        }
        nativeTorchOn = false;
    }

    @Override
    public void onPause() {
        safeDisableNativeTorch();
        super.onPause();
    }

    private void applySystemBarSafeInsets() {
        try {
            WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
            WindowInsetsControllerCompat controller =
                new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
            controller.setAppearanceLightStatusBars(true);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                controller.setAppearanceLightNavigationBars(true);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                getWindow().setStatusBarColor(Color.WHITE);
                getWindow().setNavigationBarColor(Color.WHITE);
            }

            View contentRoot = findViewById(android.R.id.content);
            if (contentRoot != null) {
                contentRoot.setBackgroundColor(Color.WHITE);
                ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (v, windowInsets) -> {
                    Insets insets = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars()
                            | WindowInsetsCompat.Type.displayCutout()
                            | WindowInsetsCompat.Type.ime()
                    );
                    v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
                    return WindowInsetsCompat.CONSUMED;
                });
                ViewCompat.requestApplyInsets(contentRoot);
            }
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleAuthIntent(intent);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        applySystemBarSafeInsets();

        if (this.bridge == null || this.bridge.getWebView() == null) {
            return;
        }

        final WebView mainWebView = this.bridge.getWebView();
        WebSettings mainSettings = mainWebView.getSettings();
        cleanWebViewUserAgent(mainSettings);
        mainSettings.setSupportMultipleWindows(true);
        mainSettings.setJavaScriptCanOpenWindowsAutomatically(true);

        final CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(mainWebView, true);

        mainWebView.addJavascriptInterface(new AlIdrisiNativeBridge(), "AlIdrisiAndroid");

        mainWebView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url != null && (url.startsWith("https://") || url.startsWith("http://"))) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Exception ignored) {
                }
            }
        });

        mainWebView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {
            @Override
            public boolean onCreateWindow(
                WebView view,
                boolean isDialog,
                boolean isUserGesture,
                Message resultMsg
            ) {
                if (resultMsg == null || !(resultMsg.obj instanceof WebView.WebViewTransport)) {
                    return false;
                }

                WebView.HitTestResult hit = view.getHitTestResult();
                if (hit != null) {
                    int hitType = hit.getType();
                    String extra = hit.getExtra();
                    if (
                        (hitType == WebView.HitTestResult.SRC_ANCHOR_TYPE ||
                         hitType == WebView.HitTestResult.SRC_IMAGE_ANCHOR_TYPE) &&
                        extra != null
                    ) {
                        Uri targetUri = Uri.parse(extra);
                        if (!isAuthOrInternalUrl(targetUri)) {
                            try {
                                startActivity(new Intent(Intent.ACTION_VIEW, targetUri));
                            } catch (Exception ignored) {
                            }
                            return false;
                        }
                    }
                }

                showGoogleAuthWebViewDialog(null, resultMsg);
                return true;
            }
        });

        handleAuthIntent(getIntent());
    }

    private boolean handleOAuthRedirectUri(Uri uri, boolean[] authCompleted) {
        if (uri == null) {
            return false;
        }
        String scheme = uri.getScheme();
        if ("alidrisiscan".equalsIgnoreCase(scheme)) {
            authCompleted[0] = true;
            dispatchAuthUrlToWebView(uri.toString());
            return true;
        }
        String host = uri.getHost();
        String path = uri.getPath();
        if (host != null
            && "iscan-517510.firebaseapp.com".equalsIgnoreCase(host)
            && path != null
            && path.startsWith("/__/auth/handler")) {
            String frag = uri.getEncodedFragment();
            String query = uri.getEncodedQuery();
            String payload = (frag != null && !frag.isEmpty()) ? frag : (query != null ? query : "");
            if (payload.contains("access_token=") || payload.contains("id_token=") || payload.contains("error=")) {
                authCompleted[0] = true;
                dispatchAuthUrlToWebView("alidrisiscan://auth-callback#" + payload);
                return true;
            }
        }
        return false;
    }

    private void showGoogleAuthWebViewDialog(final String initialUrl, final Message transportMsg) {
        dismissActiveAuthDialog();

        final Dialog authDialog = new Dialog(
            MainActivity.this,
            android.R.style.Theme_DeviceDefault_Light_NoActionBar
        );
        activeAuthDialog = authDialog;
        final boolean[] authCompleted = new boolean[] { false };
        final CookieManager cookieManager = CookieManager.getInstance();

        final WebView popupWebView = new WebView(MainActivity.this);
        popupWebView.setVisibility(View.INVISIBLE);
        WebSettings popupSettings = popupWebView.getSettings();
        popupSettings.setJavaScriptEnabled(true);
        popupSettings.setDomStorageEnabled(true);
        popupSettings.setDatabaseEnabled(true);
        popupSettings.setSupportMultipleWindows(true);
        popupSettings.setJavaScriptCanOpenWindowsAutomatically(true);
        cleanWebViewUserAgent(popupSettings);
        stripRequestedWithHeader(popupSettings);
        cookieManager.setAcceptThirdPartyCookies(popupWebView, true);

        LinearLayout root = new LinearLayout(MainActivity.this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setBackgroundColor(Color.WHITE);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout()
                    | WindowInsetsCompat.Type.ime()
            );
            v.setPadding(insets.left, insets.top, insets.right, insets.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        LinearLayout header = new LinearLayout(MainActivity.this);
        header.setOrientation(LinearLayout.HORIZONTAL);
        header.setBackgroundColor(Color.parseColor("#0B253C"));
        header.setGravity(Gravity.CENTER_VERTICAL);
        int padH = (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            14,
            getResources().getDisplayMetrics()
        );
        int padV = (int) TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            10,
            getResources().getDisplayMetrics()
        );
        header.setPadding(padH, padV, padH, padV);

        TextView titleView = new TextView(MainActivity.this);
        titleView.setText("Google Sign-In · I-Scan");
        titleView.setTextColor(Color.WHITE);
        titleView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        LinearLayout.LayoutParams titleParams = new LinearLayout.LayoutParams(
            0,
            ViewGroup.LayoutParams.WRAP_CONTENT,
            1.0f
        );
        header.addView(titleView, titleParams);

        TextView closeBtn = new TextView(MainActivity.this);
        closeBtn.setText("✕");
        closeBtn.setTextColor(Color.WHITE);
        closeBtn.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        closeBtn.setPadding(padH, 0, padH / 2, 0);
        closeBtn.setOnClickListener(v -> authDialog.cancel());
        header.addView(closeBtn);

        final FrameLayout contentContainer = new FrameLayout(MainActivity.this);
        contentContainer.setBackgroundColor(Color.parseColor("#F8FAFC"));

        final LinearLayout loadingOverlay = new LinearLayout(MainActivity.this);
        loadingOverlay.setOrientation(LinearLayout.VERTICAL);
        loadingOverlay.setGravity(Gravity.CENTER);
        loadingOverlay.setBackgroundColor(Color.parseColor("#F8FAFC"));
        loadingOverlay.setPadding(padH * 2, padH * 2, padH * 2, padH * 2);

        ProgressBar spinner = new ProgressBar(MainActivity.this);
        loadingOverlay.addView(spinner);

        TextView loadingLabel = new TextView(MainActivity.this);
        loadingLabel.setText("جاري الاتصال بحساب Google...");
        loadingLabel.setTextColor(Color.parseColor("#0F172A"));
        loadingLabel.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        loadingLabel.setPadding(0, padV, 0, 0);
        loadingLabel.setGravity(Gravity.CENTER);
        loadingOverlay.addView(loadingLabel);

        contentContainer.addView(
            popupWebView,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );
        contentContainer.addView(
            loadingOverlay,
            new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        );

        root.addView(
            header,
            new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
            )
        );
        root.addView(
            contentContainer,
            new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                0,
                1.0f
            )
        );

        authDialog.setContentView(root);
        authDialog.setOnDismissListener(d -> {
            if (activeAuthDialog == authDialog) {
                activeAuthDialog = null;
            }
            try {
                popupWebView.stopLoading();
                popupWebView.destroy();
            } catch (Exception ignored) {
            }
            if (!authCompleted[0]) {
                dispatchAuthUrlToWebView("alidrisiscan://auth-callback#error=oauth_cancelled");
            }
        });

        popupWebView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onCloseWindow(WebView window) {
                dismissActiveAuthDialog();
            }
        });

        popupWebView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView wv, String url, android.graphics.Bitmap favicon) {
                if (url != null) {
                    if (handleOAuthRedirectUri(Uri.parse(url), authCompleted)) {
                        wv.stopLoading();
                        return;
                    }
                    if (!url.startsWith("about:")) {
                        loadingOverlay.setVisibility(View.GONE);
                        popupWebView.setVisibility(View.VISIBLE);
                    }
                }
            }

            @Override
            public void onPageFinished(WebView wv, String url) {
                if (url != null) {
                    if (handleOAuthRedirectUri(Uri.parse(url), authCompleted)) {
                        wv.stopLoading();
                        return;
                    }
                    if (!url.startsWith("about:")) {
                        loadingOverlay.setVisibility(View.GONE);
                        popupWebView.setVisibility(View.VISIBLE);
                    }
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView wv, WebResourceRequest request) {
                Uri url = request != null ? request.getUrl() : null;
                if (handleOAuthRedirectUri(url, authCompleted)) {
                    return true;
                }
                if (url != null && !isAuthOrInternalUrl(url)) {
                    dismissActiveAuthDialog();
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url));
                    } catch (Exception ignored) {
                    }
                    return true;
                }
                return false;
            }
        });

        authDialog.show();

        if (initialUrl != null && !initialUrl.isEmpty()) {
            popupWebView.loadUrl(initialUrl);
        } else if (transportMsg != null && transportMsg.obj instanceof WebView.WebViewTransport) {
            mainHandler.postDelayed(() -> {
                try {
                    if (authDialog.isShowing()) {
                        String currentUrl = popupWebView.getUrl();
                        if (currentUrl == null || currentUrl.isEmpty() || currentUrl.startsWith("about:")) {
                            dismissActiveAuthDialog();
                        }
                    }
                } catch (Exception ignored) {
                }
            }, 20000);

            WebView.WebViewTransport transport = (WebView.WebViewTransport) transportMsg.obj;
            transport.setWebView(popupWebView);
            transportMsg.sendToTarget();
        }
    }

    @Override
    public void onDestroy() {
        safeDisableNativeTorch();
        dismissActiveAuthDialog();
        if (activePrintWebView != null) {
            try {
                activePrintWebView.stopLoading();
                activePrintWebView.destroy();
            } catch (Exception ignored) {
            }
            activePrintWebView = null;
        }
        super.onDestroy();
    }
}
`;
fs.writeFileSync(mainActivityPath, mainActivityJava, 'utf-8');
console.log('Configured MainActivity.java with native Android print, share, download, safe area insets & Google Auth popups');

// 5. Copy Al-Idrisi Scan icons into Android mipmap & splash slots
const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
const icon192 = path.join(rootDir, 'public', 'pwa-192x192.png');
const icon512 = path.join(rootDir, 'public', 'pwa-512x512.png');
const iconMaskable = path.join(rootDir, 'public', 'pwa-maskable-512x512.png');

const mipmaps = [
  { dir: 'mipmap-mdpi', src: icon192 },
  { dir: 'mipmap-hdpi', src: icon192 },
  { dir: 'mipmap-xhdpi', src: icon192 },
  { dir: 'mipmap-xxhdpi', src: icon512 },
  { dir: 'mipmap-xxxhdpi', src: icon512 },
];

for (const m of mipmaps) {
  const targetDir = path.join(resDir, m.dir);
  if (!fs.existsSync(targetDir)) continue;
  if (fs.existsSync(m.src)) {
    fs.copyFileSync(m.src, path.join(targetDir, 'ic_launcher.png'));
    fs.copyFileSync(m.src, path.join(targetDir, 'ic_launcher_round.png'));
  }
  if (fs.existsSync(iconMaskable)) {
    fs.copyFileSync(iconMaskable, path.join(targetDir, 'ic_launcher_foreground.png'));
  }
}

if (fs.existsSync(icon512)) {
  const splashTargets = [
    'drawable/splash.png',
    'drawable-land-hdpi/splash.png',
    'drawable-land-mdpi/splash.png',
    'drawable-land-xhdpi/splash.png',
    'drawable-land-xxhdpi/splash.png',
    'drawable-land-xxxhdpi/splash.png',
    'drawable-port-hdpi/splash.png',
    'drawable-port-mdpi/splash.png',
    'drawable-port-xhdpi/splash.png',
    'drawable-port-xxhdpi/splash.png',
    'drawable-port-xxxhdpi/splash.png',
  ];
  for (const rel of splashTargets) {
    const dest = path.join(resDir, rel);
    if (fs.existsSync(path.dirname(dest))) {
      fs.copyFileSync(icon512, dest);
    }
  }
}

console.log('Synced Al-Idrisi Scan launcher icons & splash screen into android/app/src/main/res');

// 6. Configure Google Maven Central mirrors in Gradle files to avoid HTTP 429 rate-limits on CI
const mirrorBlock = [
  'maven { url "https://maven-central.storage-download.googleapis.com/maven2/" }',
  '        maven { url "https://maven-central-eu.storage-download.googleapis.com/maven2/" }',
  '        mavenCentral()',
].join('\n');

const gradleFilesToMirror = [
  path.join(androidDir, 'build.gradle'),
  path.join(rootDir, 'node_modules', '@capacitor', 'android', 'capacitor', 'build.gradle'),
  path.join(rootDir, 'node_modules', '@capacitor', 'android', 'capacitor-cordova', 'build.gradle'),
];

for (const gradleFile of gradleFilesToMirror) {
  if (!fs.existsSync(gradleFile)) continue;
  let content = fs.readFileSync(gradleFile, 'utf-8');
  if (!content.includes('maven-central.storage-download.googleapis.com')) {
    content = content.replace(/mavenCentral\(\)/g, mirrorBlock);
    fs.writeFileSync(gradleFile, content, 'utf-8');
    console.log(`Configured GCS Maven Central mirror in ${path.relative(rootDir, gradleFile)}`);
  }
}

// 7. Tune android/gradle.properties for reliable CI & low-concurrency Maven downloads
const gradlePropsPath = path.join(androidDir, 'gradle.properties');
if (fs.existsSync(gradlePropsPath)) {
  let props = fs.readFileSync(gradlePropsPath, 'utf-8');
  props = props.replace(/org\.gradle\.jvmargs=-Xmx\d+m/, 'org.gradle.jvmargs=-Xmx2048m');
  const extraProps = [
    'org.gradle.workers.max=2',
    'org.gradle.parallel=false',
    'systemProp.http.keepAlive=true',
    'systemProp.https.keepAlive=true',
  ];
  for (const propLine of extraProps) {
    const key = propLine.split('=')[0];
    if (!props.includes(key)) {
      props += `\n${propLine}`;
    }
  }
  fs.writeFileSync(gradlePropsPath, `${props.trim()}\n`, 'utf-8');
  console.log('Updated android/gradle.properties for stable Gradle builds');
}

// 8. Increase Gradle wrapper network timeout & retries
const wrapperPropsPath = path.join(androidDir, 'gradle', 'wrapper', 'gradle-wrapper.properties');
if (fs.existsSync(wrapperPropsPath)) {
  let wrapperProps = fs.readFileSync(wrapperPropsPath, 'utf-8');
  wrapperProps = wrapperProps
    .replace(/networkTimeout=\d+/, 'networkTimeout=60000')
    .replace(/retries=\d+/, 'retries=3');
  fs.writeFileSync(wrapperPropsPath, wrapperProps, 'utf-8');
  console.log('Updated gradle-wrapper.properties networkTimeout=60000, retries=3');
}

