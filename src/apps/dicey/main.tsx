import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../shared/theme/ThemeProvider";
import { Dicey } from "./Dicey";

/** Dicey entry point: mounts the app at `/apps/dicey/`. */
const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <Dicey />
    </ThemeProvider>
  </StrictMode>,
);
