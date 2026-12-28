import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.akashtyagi.vani',
  appName: 'Vani',
  webDir: 'dist',
  backgroundColor: '#070B14',
  android: {
    backgroundColor: '#070B14',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
    adjustMarginsForEdgeToEdge: 'auto',
  },
};

export default config;
