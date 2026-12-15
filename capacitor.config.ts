import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "dev.intuit.mobile",
  appName: "Intuit",
  webDir: "dist-mobile",
  ios: { contentInset: "never" },
};

export default config;
