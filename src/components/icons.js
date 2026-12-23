import { html } from "htm/preact";

const PATHS = {
  home: "M4 11 12 4l8 7M6 9.500V20h12V9.500",
  insights: "M5 20v-7M12 20V4M19 20v-11",
  chevron: "M15 5l-7 7 7 7",
  more: "M12 5.500v.01M12 12v.01M12 18.500v.01",
  search: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13zM20 20l-4.700-4.700",
  refresh: "M20 5v5h-5M4 19v-5h5M19 10a7.500 7.500 0 0 0-13.500-2.500M5 14a7.500 7.500 0 0 0 13.500 2.500",
  edit: "M4 20l1-4L16 5l3 3L8 19zM13.500 7.500l3 3",
  install: "M7 3h10v18H7zM12 8v6M9.500 11.500 12 14l2.500-2.500",
  flame: "M13 2.500c.5 4 5.500 5.500 5.500 11.500a6.500 6.500 0 0 1-13 0c0-2.500 1.500-4 2-5.500 1.200.8 1.700 1.900 1.900 3C11.500 9.500 12.700 6.500 13 2.500z",
  check: "M5 12.500 10 17.500 19 7",
  move: "M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3",
  share: "M12 15V4M8 7.500 12 3.500l4 4M6 12v8h12v-8",
  engine: "M8 8h8v8H8zM10 4v4M14 4v4M10 16v4M14 16v4M4 10h4M4 14h4M16 10h4M16 14h4",
  plus: "M12 5v14M5 12h14",
  games: "M4 5h16M4 10h16M4 15h10M4 20h7",
  board: "M4 4h16v16H4zM12 4v16M4 12h16",
  play: "M7 5.5v13l11-6.5z",
  train: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  settings: "M4 7h9M19 7h1M4 17h1M11 17h9M16 4.5v5M8 14.5v5",
  first: "M6 5v14M19 5l-9 7 9 7z",
  back: "M16 5l-9 7 9 7z",
  next: "M8 5l9 7-9 7z",
  last: "M18 5v14M5 5l9 7-9 7z",
  flip: "M7 4v15M3.5 15.5 7 19l3.5-3.5M17 20V5M13.5 8.5 17 5l3.5 3.5",
  close: "M6 6l12 12M18 6 6 18",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  hint: "M9 18h6M10 21h4M12 3a6 6 0 0 1 3.5 10.9c-.5.4-.5 1.1-.5 1.6H9c0-.5 0-1.200-.5-1.600A6 6 0 0 1 12 3z",
  undo: "M9 6 4 11l5 5M4 11h10a5 5 0 0 1 0 10h-2",
  flag: "M6 21V4h12l-3 4.500L18 13H6",
  eye: "M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM12 14.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z",
  save: "M12 4v11M7 11l5 5 5-5M5 20h14",
};

export const Icon = ({ name, size = 20 }) => html`
  <svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width=${name === "more" ? 3.2 : 1.8}
    stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d=${PATHS[name]} /></svg>`;

export const IconButton = ({ icon, label, ...props }) => html`
  <button type="button" class="icon-btn" aria-label=${label} title=${label} ...${props}><${Icon} name=${icon} /></button>`;
