import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// The bar's typeface, bundled so it looks the same on every machine.
import "@fontsource/inter/400.css";
import { App } from "./App";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from index.html");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
