import type { CapacitorConfig } from '@capacitor/cli';

// The native shell (ADR 3, "As built: the native shell"): the built web app (dist) inside an iOS
// and an Android app. The identifier is a placeholder.
const config: CapacitorConfig = {
  appId: 'com.example.surfasong',
  appName: 'Surf a Song',
  webDir: 'dist',
  backgroundColor: '#1b1464',
  ios: { contentInset: 'never' },
  plugins: {
    SplashScreen: {
      // The page hides it once the first screen has drawn (src/native/shell.ts).
      launchAutoHide: false,
      backgroundColor: '#1b1464',
      showSpinner: false,
    },
  },
};

export default config;
