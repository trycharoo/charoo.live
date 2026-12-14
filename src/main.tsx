import React from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { applyTheme, readTheme } from "./theme-browser";
import "./style.css";
applyTheme(readTheme());
// Chrome fires this once, often before React mounts; stash it so App can pick it up.
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  (window as any).deferredInstall = e;
});
createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
if ("serviceWorker" in navigator)
  window.addEventListener("load", () =>
    navigator.serviceWorker.register("/sw.js").catch(() => {}),
  );
