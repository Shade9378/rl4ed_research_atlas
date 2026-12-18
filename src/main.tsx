import { createRoot } from "react-dom/client";
import { App } from "./App";
import "@fontsource-variable/newsreader/standard.css";
import "@fontsource/ibm-plex-sans/latin-400.css";
import "@fontsource/ibm-plex-sans/latin-500.css";
import "@fontsource/cormorant-garamond/latin-600.css";
import "./style.css";

createRoot(document.getElementById("root")!).render(<App />);

if (import.meta.env.MODE === "pages" && "serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js")
    .catch((error) => console.warn("Offline cache unavailable", error));
}
