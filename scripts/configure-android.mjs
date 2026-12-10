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
const rawVersion = String(pkg.version || '1.4.0').replace(/^v/, '');
const [maj = 1, min = 4, pat = 0] = rawVersion.split('.').map((n) => parseInt(n, 10) || 0);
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

