export interface BiBersihCapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  backgroundColor: string;
  server: {
    androidScheme: 'https';
    cleartext: boolean;
  };
  ios: {
    contentInset: 'always';
    backgroundColor: string;
  };
  android: {
    backgroundColor: string;
    allowMixedContent: boolean;
  };
  plugins: {
    SplashScreen: {
      launchAutoHide: boolean;
      backgroundColor: string;
      showSpinner: boolean;
    };
    StatusBar: {
      style: 'DARK';
      backgroundColor: string;
    };
  };
}

const config: BiBersihCapacitorConfig = {
  appId: 'id.bibersih.app',
  appName: 'BiBersih',
  webDir: 'dist',
  backgroundColor: '#FFFFFF',
  server: {
    androidScheme: 'https',
    cleartext: false,
  },
  ios: {
    contentInset: 'always',
    backgroundColor: '#FFFFFF',
  },
  android: {
    backgroundColor: '#FFFFFF',
    allowMixedContent: false,
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: true,
      backgroundColor: '#FFFFFF',
      showSpinner: false,
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#FFFFFF',
    },
  },
};

export default config;
