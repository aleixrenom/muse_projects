import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../shared/theme/ThemeProvider";
import { Divvy } from "./Divvy";

/** Divvy entry point: mounts the app at `/apps/divvy/`. */
const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <Divvy />
    </ThemeProvider>
  </StrictMode>,
);
