import { html } from "htm/preact";
import { signal } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { Icon } from "./components/icons.js";
import { Games } from "./views/games.js";
import { Review } from "./views/review.js";
import { Play } from "./views/play.js";
import { Train } from "./views/train.js";
import { Settings } from "./views/settings.js";
import { settings, toast } from "./store.js";

const route = signal(location.hash.slice(2) || "games");
addEventListener("hashchange", () => (route.value = location.hash.slice(2) || "games"));

const NAV = [
  ["games", "Games"],
  ["board", "Board"],
  ["play", "Play"],
  ["train", "Train"],
  ["settings", "Settings"],
];

export function App() {
  settings.value;
  const [page, param] = route.value.split("/");
  useEffect(() => {
    const name = NAV.find(([id]) => id === page)?.[1] ?? "Review";
    document.title = `${name} | Chess Analyzer`;
    document.querySelector(".page")?.scrollTo(0, 0);
  }, [page, param]);
  const section = page === "review" ? "games" : page;
  return html`
    <nav class="nav" aria-label="Main">
      <a class="logo" href="#/games" aria-label="Chess Analyzer home"><span class="logo-mark"></span></a>
      ${NAV.map(([id, label]) => html`
        <a href=${`#/${id}`} class="nav-link nav-${id}" aria-current=${section === id ? "page" : null}><${Icon} name=${id} size=${22} /><span>${label}</span></a>`)}
    </nav>
    <main class="page page-${page}">
      ${page === "review" ? html`<${Review} key=${param} id=${param} />`
        : page === "board" ? html`<${Review} key="board" />`
        : page === "play" ? html`<${Play} />`
        : page === "train" ? html`<${Train} key=${param} param=${param} />`
        : page === "settings" ? html`<${Settings} />`
        : html`<${Games} />`}
    </main>
    <div class="toast-area" role="status">
      ${toast.value && html`
        <div class="toast">${toast.value.message}
          ${toast.value.action && html`<button type="button" onClick=${() => (toast.value.action.run(), (toast.value = null))}>${toast.value.action.label}</button>`}
        </div>`}
    </div>`;
}
