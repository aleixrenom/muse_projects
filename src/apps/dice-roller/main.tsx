import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../shared/theme/ThemeProvider";
import { DiceRoller } from "./DiceRoller";

/** Dice roller entry point: mounts the app at `/apps/dice-roller/`. */
const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <DiceRoller />
    </ThemeProvider>
  </StrictMode>,
);

// Offline support, scoped to this app only. Registered after load so it
// never competes with first paint; failures are silent (the app still
// works online and from localStorage).
if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker
      .register("/apps/dice-roller/sw.js", { scope: "/apps/dice-roller/" })
      .catch(() => undefined);
  });
}
