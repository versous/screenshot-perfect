import type { SFSymbol } from "sf-symbols-typescript";

/** The four places of the app, in bar order. The tab bar and every link to a tab read this list. */
export const tabs: { name: string; title: string; icon: SFSymbol; iconSelected: SFSymbol }[] = [
  { name: "index", title: "Accueil", icon: "house", iconSelected: "house.fill" },
  { name: "library", title: "Bibliothèque", icon: "books.vertical", iconSelected: "books.vertical.fill" },
  { name: "search", title: "Recherche", icon: "magnifyingglass", iconSelected: "magnifyingglass" },
  { name: "profile", title: "Profil", icon: "person", iconSelected: "person.fill" },
];
