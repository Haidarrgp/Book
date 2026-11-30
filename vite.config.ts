import path from "path";
import { fileURLToPath } from "url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import { createHash } from "crypto";
import { defineConfig, type Plugin } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/** يبصم ملف sw.js ببصمة النسخة حتى يُكتشف التحديث فورًا عند تغيّر المحتوى */
function swVersion(): Plugin {
  return {
    name: "sw-version",
    apply: "build",
    async closeBundle() {
      // يعمل بعد نسخ public/ إلى dist
      const swPath = path.join(__dirname, "dist", "sw.js");
      if (!fs.existsSync(swPath)) return;
      const stamp = createHash("sha1").update(String(Date.now())).digest("hex").slice(0, 10);
      const src = fs.readFileSync(swPath, "utf8");
      fs.writeFileSync(swPath, src.replace(/__SW_VERSION__/g, stamp));
    },
  };
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss(), viteSingleFile(), swVersion()],
  // السماح بالمعاينة من نطاقات الاستضافة (sandbox / ngrok / غيرها) دون كسر الحماية محليًا
  preview: { host: true, allowedHosts: true },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
    },
  },
});
