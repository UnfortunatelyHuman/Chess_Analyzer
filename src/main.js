import { render } from "preact";
import { html } from "htm/preact";
import { App } from "./app.js";
import { loadOpenings } from "./lib/openings.js";
import { notify, openingsReady } from "./store.js";
import { importText } from "./import.js";

render(html`<${App} />`, document.getElementById("app"));

loadOpenings()
  .then(() => (openingsReady.value = true))
  .catch(() => {}); // Names are a nicety; everything else works without them.

// Something shared to the installed app arrives in the address.
const shared = new URLSearchParams(location.search);
const text = [shared.get("title"), shared.get("text"), shared.get("url")].filter(Boolean);
if (text.length) {
  history.replaceState(null, "", location.pathname);
  importText(text.find((t) => /\[Event\s|https?:/.test(t)) ?? text.at(-1)).catch((e) => notify(e.message));
}

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js");
