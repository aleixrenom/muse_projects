import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Multi-page mode: every mini-app is its own entry point with its own
// URL and bundle, sharing code through src/shared. Adding an app means
// adding one HTML entry here (see README).
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        divvy: resolve(import.meta.dirname, "apps/divvy/index.html"),
        dicey: resolve(import.meta.dirname, "apps/dicey/index.html"),
        cycle: resolve(import.meta.dirname, "apps/cycle/index.html"),
        grocer: resolve(import.meta.dirname, "apps/grocer/index.html"),
        diceRoller: resolve(import.meta.dirname, "apps/dice-roller/index.html"),
      },
    },
  },
});
