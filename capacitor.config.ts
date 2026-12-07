import type { CapacitorConfig } from "@capacitor/cli";
const config: CapacitorConfig = {
  appId: "com.oriant.minecraftpanel",
  appName: "Minecraft Server Panel",
  webDir: "public",
  server: process.env.CAPACITOR_SERVER_URL ? { url: process.env.CAPACITOR_SERVER_URL, cleartext: false } : undefined
};
export default config;
