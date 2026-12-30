import { render } from "preact";
import { html } from "htm/preact";
import { App } from "./app.js";
import { loadOpenings } from "./lib/openings.js";
import { notify, openingsReady } from "./store.js";
import { importText } from "./import.js";

function start() {
  render(html`<${App} />`, document.getElementById("app"));

  loadOpenings()
    .then(() => (openingsReady.value = true))
    .catch(() => {}); // Names are a nicety; everything else works without them.

  // Something shared to the installed app arrives in the address.
  const shared = new URLSearchParams(location.search);
  const text = [shared.get("title"), shared.get("text"), shared.get("url")].filter(Boolean);
  if (text.length) {
    history.replaceState(null, "", location.pathname);
    importText(text.find((t) => /\[Event\s|https?:/.test(t)) ?? text.at(-1), { shared: true }).catch((e) => notify(e.message));
  }

  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js");
}

// Inside another site's frame, that site could trick someone into pressing our buttons.
if (window.top === window.self) start();
else render(html`<p><a href="./" target="_blank" rel="noopener">Open Chess Analyzer</a></p>`, document.getElementById("app"));
