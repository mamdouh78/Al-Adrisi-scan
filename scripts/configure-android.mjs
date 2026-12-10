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

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf-8'));
const rawVersion = String(pkg.version || '1.7.0').replace(/^v/, '');
const [maj = 1, min = 7, pat = 0] = rawVersion.split('.').map((n) => parseInt(n, 10) || 0);
const versionCode = maj * 10000 + min * 100 + pat;

// 1. Update app/build.gradle versionCode, versionName, and optional release signing
const appBuildGradlePath = path.join(androidDir, 'app', 'build.gradle');
if (fs.existsSync(appBuildGradlePath)) {
  let gradle = fs.readFileSync(appBuildGradlePath, 'utf-8');
  gradle = gradle
    .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
    .replace(/versionName\s+"[^"]+"/, `versionName "${rawVersion}"`);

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
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                signingConfig signingConfigs.release
            }`;
    gradle = gradle.replace(/buildTypes\s*\{\s*release\s*\{/, signingBlock);
  }

  fs.writeFileSync(appBuildGradlePath, gradle, 'utf-8');
  console.log(
    `Updated app/build.gradle -> versionName=${rawVersion}, versionCode=${versionCode} (upgrade-ready)`
  );
}

// 2. Update strings.xml with Arabic app name
const stringsPath = path.join(androidDir, 'app', 'src', 'main', 'res', 'values', 'strings.xml');
if (fs.existsSync(stringsPath)) {
  let stringsXml = fs.readFileSync(stringsPath, 'utf-8');
  stringsXml = stringsXml
    .replace(/<string name="app_name">[^<]*<\/string>/, '<string name="app_name">الإدريسي سكان</string>')
    .replace(
      /<string name="title_activity_main">[^<]*<\/string>/,
      '<string name="title_activity_main">الإدريسي سكان</string>'
    );
  fs.writeFileSync(stringsPath, stringsXml, 'utf-8');
  console.log('Updated strings.xml with app name الإدريسي سكان');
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

  const requiredPermissions = [
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
  ];

  const missing = requiredPermissions.filter((perm) => !manifest.includes(perm));
  if (missing.length > 0) {
    manifest = manifest.replace(
      '</manifest>',
      `    ${missing.join('\n    ')}\n</manifest>`
    );
  }

  fs.writeFileSync(manifestPath, manifest, 'utf-8');
  console.log('Configured AndroidManifest.xml camera & storage permissions');
}

// 4b. Configure MainActivity.java so Google / Firebase Sign-In popups open inside the app cleanly
const mainActivityDir = path.join(
  androidDir,
  'app',
  'src',
  'main',
  'java',
  'com',
  'alidrisi',
  'scan'
);
fs.mkdirSync(mainActivityDir, { recursive: true });
const mainActivityPath = path.join(mainActivityDir, 'MainActivity.java');
const mainActivityJava = `package com.alidrisi.scan;

import android.app.Dialog;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.LinearLayout;
import android.widget.TextView;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

public class MainActivity extends BridgeActivity {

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
            || lower.equals("apis.google.com")
            || lower.equals("accounts.youtube.com")
            || lower.endsWith(".google.com")
            || lower.endsWith(".googleapis.com")
            || lower.endsWith(".gstatic.com")
            || lower.endsWith(".firebaseapp.com")
            || lower.endsWith(".web.app");
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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

                final Dialog authDialog = new Dialog(
                    MainActivity.this,
                    android.R.style.Theme_DeviceDefault_Light_NoActionBar
                );
                final WebView popupWebView = new WebView(MainActivity.this);
                WebSettings popupSettings = popupWebView.getSettings();
                popupSettings.setJavaScriptEnabled(true);
                popupSettings.setDomStorageEnabled(true);
                popupSettings.setDatabaseEnabled(true);
                popupSettings.setSupportMultipleWindows(true);
                popupSettings.setJavaScriptCanOpenWindowsAutomatically(true);
                cleanWebViewUserAgent(popupSettings);
                cookieManager.setAcceptThirdPartyCookies(popupWebView, true);

                LinearLayout root = new LinearLayout(MainActivity.this);
                root.setOrientation(LinearLayout.VERTICAL);
                root.setBackgroundColor(Color.WHITE);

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
                titleView.setText("Google Sign-In · الإدريسي سكان");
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

                root.addView(
                    header,
                    new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT
                    )
                );
                root.addView(
                    popupWebView,
                    new LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        0,
                        1.0f
                    )
                );

                authDialog.setContentView(root);
                authDialog.setOnDismissListener(d -> {
                    try {
                        popupWebView.stopLoading();
                        popupWebView.destroy();
                    } catch (Exception ignored) {
                    }
                });

                popupWebView.setWebChromeClient(new WebChromeClient() {
                    @Override
                    public void onCloseWindow(WebView window) {
                        try {
                            if (authDialog.isShowing()) {
                                authDialog.dismiss();
                            }
                        } catch (Exception ignored) {
                        }
                    }
                });

                popupWebView.setWebViewClient(new WebViewClient() {
                    @Override
                    public boolean shouldOverrideUrlLoading(WebView wv, WebResourceRequest request) {
                        Uri url = request != null ? request.getUrl() : null;
                        if (url != null && !isAuthOrInternalUrl(url)) {
                            try {
                                if (authDialog.isShowing()) {
                                    authDialog.dismiss();
                                }
                            } catch (Exception ignored) {
                            }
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
                WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;
                transport.setWebView(popupWebView);
                resultMsg.sendToTarget();
                return true;
            }
        });
    }
}
`;
fs.writeFileSync(mainActivityPath, mainActivityJava, 'utf-8');
console.log('Configured MainActivity.java for in-app Google Auth popups');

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

