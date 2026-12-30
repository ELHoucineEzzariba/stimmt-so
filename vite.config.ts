import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  // Beide werden erst nach einem Klick geladen. Ohne diesen Eintrag lädt der Entwicklungsserver dann die Seite neu
  optimizeDeps: { include: ["pdfjs-dist", "pdf-lib"] },
  test: { environment: "jsdom" },
});
