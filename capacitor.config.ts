import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.akashtyagi.vani',
  appName: 'Vani',
  webDir: 'dist',
  backgroundColor: '#E6EEF8',
  android: {
    backgroundColor: '#E6EEF8',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    adjustMarginsForEdgeToEdge: 'auto',
  },
};

export default config;
