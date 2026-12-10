import type { CapacitorConfig } from '@capacitor/cli';

const liveServerUrl = process.env.CAPACITOR_SERVER_URL?.trim();

const config: CapacitorConfig = {
  appId: 'com.alidrisi.scan',
  appName: 'الإدريسي سكان',
  webDir: 'dist',
  android: {
    allowMixedContent: true,
    backgroundColor: '#f8fafc',
  },
  server: liveServerUrl
    ? {
        url: liveServerUrl,
        cleartext: liveServerUrl.startsWith('http://'),
        androidScheme: 'https',
        allowNavigation: [
          'accounts.google.com',
          'apis.google.com',
          'accounts.youtube.com',
          '*.google.com',
          '*.googleapis.com',
          '*.gstatic.com',
          '*.firebaseapp.com',
          '*.web.app',
        ],
      }
    : {
        androidScheme: 'https',
        allowNavigation: [
          'accounts.google.com',
          'apis.google.com',
          'accounts.youtube.com',
          '*.google.com',
          '*.googleapis.com',
          '*.gstatic.com',
          '*.firebaseapp.com',
          '*.web.app',
        ],
      },
};

export default config;
