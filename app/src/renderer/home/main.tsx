import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import { ExportStage } from "./ExportStage";
import { HomeApp } from "./HomeApp";

const root = document.getElementById("root");
if (!root) throw new Error("#root is missing from home.html");

createRoot(root).render(<StrictMode>{window.tujieExport ? <ExportStage /> : <HomeApp />}</StrictMode>);
