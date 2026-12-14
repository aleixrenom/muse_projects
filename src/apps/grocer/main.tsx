import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../shared/theme/ThemeProvider";
import { Grocer } from "./Grocer";

/** Grocer entry point: mounts the app at `/apps/grocer/`. */
const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <Grocer />
    </ThemeProvider>
  </StrictMode>,
);
