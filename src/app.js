import { html } from "htm/preact";
import { signal } from "@preact/signals";
import { useEffect, useErrorBoundary } from "preact/hooks";
import { Icon } from "./components/icons.js";
import { focused } from "./components/workspace.js";
import { Home } from "./views/home.js";
import { Games } from "./views/games.js";
import { Review } from "./views/review.js";
import { Play } from "./views/play.js";
import { Train } from "./views/train.js";
import { Insights } from "./views/insights.js";
import { Editor } from "./views/editor.js";
import { Settings } from "./views/settings.js";
import { Confetti } from "./components/celebrate.js";
import { celebrate, notify, settings, toast } from "./store.js";

const decode = (part) => {
  try {
    return decodeURIComponent(part);
  } catch {
    return ""; // a mangled link
  }
};
const read = () => location.hash.slice(2).split("/").map(decode);
const route = signal(read());
addEventListener("hashchange", () => (route.value = read()));

const NAV = [
  ["home", "Home"],
  ["games", "Games"],
  ["train", "Train"],
  ["play", "Play"],
  ["insights", "Insights"],
  ["board", "Board"],
  ["settings", "Settings"],
];
const TITLES = { review: "Review", editor: "Set up a position" };
const PARENT = { review: "games", editor: "board" };

function Page({ page, a, b }) {
  switch (page) {
    case "review": return html`<${Review} key=${a} id=${a} />`;
    case "board": return html`<${Review} key="board" />`;
    case "editor": return html`<${Editor} key=${a} fen=${a} />`;
    case "games": return html`<${Games} />`;
    case "play": return html`<${Play} key=${a} fen=${a} />`;
    case "train": return html`<${Train} key=${`${a}/${b}`} mode=${a} param=${b} />`;
    case "insights": return html`<${Insights} />`;
    case "settings": return html`<${Settings} />`;
    default: return html`<${Home} />`;
  }
}

/** One broken screen shouldn't take the rest of the app with it. */
function Guard({ children }) {
  const [error] = useErrorBoundary((e) => console.error(e));
  if (!error) return children;
  return html`<div class="page-body blank"><h1>This screen couldn't open</h1>
    <p>Your saved games are still here.</p><a class="button" href="#/home">Go home</a></div>`;
}

export function App() {
  settings.value;
  const [name, a, b] = route.value;
  const page = name || "home";
  useEffect(() => {
    document.title = `${NAV.find(([id]) => id === page)?.[1] ?? TITLES[page] ?? "Home"} | Chess Analyzer`;
    document.querySelector(".page")?.scrollTo(0, 0);
  }, [page, a, b]);
  const met = celebrate.value;
  useEffect(() => {
    if (!met) return;
    notify("That's all three goals for today!");
    const t = setTimeout(() => (celebrate.value = false), 2600);
    return () => clearTimeout(t);
  }, [met]);
  const section = PARENT[page] ?? page;
  return html`
    <div class="app ${focused.value ? "is-focused" : ""}">
      <nav class="nav" aria-label="Main">
        <a class="logo" href="#/home" aria-label="Chess Analyzer home"><span class="logo-mark"></span></a>
        ${NAV.map(([id, label]) => html`
          <a href=${`#/${id}`} class="nav-link nav-${id}" aria-current=${section === id ? "page" : null}><${Icon} name=${id} size=${23} /><span>${label}</span></a>`)}
      </nav>
      <main class="page"><${Guard} key=${route.value.join("/")}><${Page} page=${page} a=${a} b=${b} /><//></main>
      ${celebrate.value && html`<${Confetti} count=${60} />`}
      <div class="toast-area" role="status">
        ${toast.value && html`
          <div class="toast">${toast.value.message}
            ${toast.value.action && html`<button type="button" onClick=${() => (toast.value.action.run(), (toast.value = null))}>${toast.value.action.label}</button>`}
          </div>`}
      </div>
    </div>`;
}
