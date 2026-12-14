import type { CapacitorConfig } from "@capacitor/cli";

// Capacitor wraps the built web app (dist/) into the Android app in android/.
const config: CapacitorConfig = {
  appId: "com.pixelmath.app",
  appName: "Pixel Math",
  webDir: "dist",
};

export default config;
