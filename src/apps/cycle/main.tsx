import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../shared/theme/ThemeProvider";
import { Cycle } from "./Cycle";

/** Cycle entry point: mounts the app at `/apps/cycle/`. */
const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <Cycle />
    </ThemeProvider>
  </StrictMode>,
);
