import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../shared/theme/ThemeProvider";
import { Home } from "./Home";

/** Homepage entry point: mounts the Workshop shelf at `/`. */
const rootElement = document.getElementById("root");
if (rootElement === null) throw new Error("Missing #root element");

createRoot(rootElement).render(
  <StrictMode>
    <ThemeProvider>
      <Home />
    </ThemeProvider>
  </StrictMode>,
);
