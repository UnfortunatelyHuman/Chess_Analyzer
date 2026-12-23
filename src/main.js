import { render } from "preact";
import { html } from "htm/preact";
import { App } from "./app.js";
import { loadOpenings } from "./lib/openings.js";
import { openingsReady } from "./store.js";

render(html`<${App} />`, document.getElementById("app"));

loadOpenings()
  .then(() => (openingsReady.value = true))
  .catch(() => {}); // Names are a nicety; everything else works without them.

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./service-worker.js");
