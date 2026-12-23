import type { SFSymbol } from "sf-symbols-typescript";

import type { Key } from "./i18n/translate";

/** The four places of the app, in bar order. The tab bar and every link to a tab read this list. */
export const tabs: { name: string; title: Key; icon: SFSymbol; iconSelected: SFSymbol }[] = [
  { name: "index", title: "tabs.home", icon: "house", iconSelected: "house.fill" },
  { name: "library", title: "tabs.library", icon: "books.vertical", iconSelected: "books.vertical.fill" },
  { name: "search", title: "tabs.search", icon: "magnifyingglass", iconSelected: "magnifyingglass" },
  { name: "profile", title: "tabs.profile", icon: "person", iconSelected: "person.fill" },
];
