import { useSyncExternalStore } from "react";

import type { Book } from "./catalog";

export type ReaderTheme = "clair" | "sombre" | "sepia";

// Example library shown at first launch, cleared in one action from Profil.
const SAMPLES: Book[] = [
  {
    id: "monte-cristo",
    title: "Le Comte de Monte-Cristo",
    author: "Alexandre Dumas",
    category: "Aventure",
    collections: ["Classiques", "À finir cet hiver"],
    formats: ["EPUB", "M4B"],
    readProgress: 0.42,
    audioProgress: 0.31,
    readPosition: "Chapitre 48 · page 512 sur 1 216",
    audioPosition: "Chapitre 36 · 32 h 10 restantes",
    description:
      "Accusé à tort et enfermé au château d'If, Edmond Dantès s'évade, trouve un trésor et revient sous un autre nom régler ses comptes.",
    addedDaysAgo: 21,
    lastOpenedMinutesAgo: 95,
    cover: require("../assets/covers/monte-cristo.jpg"),
    tone: "tangerine",
  },
  {
    id: "vingt-mille-lieues",
    title: "Vingt mille lieues sous les mers",
    author: "Jules Verne",
    category: "Aventure",
    collections: ["Classiques"],
    formats: ["EPUB"],
    readProgress: 0.68,
    readPosition: "Deuxième partie · page 301 sur 442",
    description: "À bord du Nautilus, le professeur Aronnax découvre les fonds marins aux côtés de l'énigmatique capitaine Nemo.",
    addedDaysAgo: 34,
    lastOpenedMinutesAgo: 60 * 26,
    cover: require("../assets/covers/vingt-mille-lieues.jpg"),
    tone: "teal",
  },
  {
    id: "lupin",
    title: "Arsène Lupin, gentleman-cambrioleur",
    author: "Maurice Leblanc",
    category: "Policier",
    collections: ["À finir cet hiver"],
    formats: ["M4B"],
    audioProgress: 0.15,
    audioPosition: "Chapitre 2 · 5 h 40 restantes",
    description: "Neuf aventures du plus élégant des voleurs, toujours un coup d'avance sur l'inspecteur Ganimard.",
    addedDaysAgo: 6,
    lastOpenedMinutesAgo: 60 * 50,
    cover: require("../assets/covers/lupin.jpg"),
    tone: "magenta",
  },
  {
    id: "tour-du-monde",
    title: "Le Tour du monde en quatre-vingts jours",
    author: "Jules Verne",
    category: "Aventure",
    collections: ["Classiques"],
    formats: ["PDF"],
    readProgress: 1,
    readPosition: "Terminé",
    description: "Phileas Fogg parie qu'il fera le tour du monde en quatre-vingts jours, pas un de plus.",
    addedDaysAgo: 58,
    lastOpenedMinutesAgo: 60 * 24 * 9,
    cover: require("../assets/covers/tour-du-monde.jpg"),
    tone: "tangerine",
  },
  {
    id: "horla",
    title: "Le Horla",
    author: "Guy de Maupassant",
    category: "Fantastique",
    collections: [],
    formats: ["EPUB", "MP3"],
    readProgress: 0,
    audioProgress: 0,
    readPosition: "Pas encore commencé",
    audioPosition: "1 h 05 au total",
    description: "Le journal d'un homme persuadé qu'une présence invisible s'est installée chez lui.",
    addedDaysAgo: 2,
    cover: require("../assets/covers/horla.jpg"),
    tone: "sun",
  },
  {
    id: "candide",
    title: "Candide",
    author: "Voltaire",
    category: "Philosophie",
    collections: ["Classiques"],
    formats: ["EPUB"],
    readProgress: 0.9,
    readPosition: "Chapitre 27 · page 108 sur 120",
    description: "Chassé du plus beau des châteaux, Candide parcourt le monde et met l'optimisme de son maître à l'épreuve.",
    addedDaysAgo: 40,
    lastOpenedMinutesAgo: 60 * 24 * 3,
    cover: require("../assets/covers/candide.jpg"),
    tone: "sun",
  },
  {
    id: "miserables",
    title: "Les Misérables",
    author: "Victor Hugo",
    category: "Classique",
    collections: [],
    formats: ["MP3"],
    audioProgress: 0,
    audioPosition: "57 h au total",
    addedDaysAgo: 1,
    cover: null,
    tone: "teal",
  },
  {
    id: "carnet-bretagne",
    title: "Carnet de croquis, Bretagne",
    author: null,
    category: null,
    collections: [],
    formats: ["CBZ"],
    readProgress: 0.25,
    readPosition: "Planche 12 sur 48",
    addedDaysAgo: 12,
    lastOpenedMinutesAgo: 60 * 24 * 5,
    cover: null,
    tone: "magenta",
  },
];

/** Minutes read (text) and listened (audio) per weekday, Monday first. */
export const WEEK_MINUTES: { read: number; listened: number }[] = [
  { read: 35, listened: 20 },
  { read: 50, listened: 0 },
  { read: 0, listened: 45 },
  { read: 70, listened: 15 },
  { read: 25, listened: 30 },
  { read: 80, listened: 40 },
  { read: 40, listened: 25 },
];
export const STREAK_DAYS = 6;

type State = { books: Book[]; readerTheme: ReaderTheme };

let state: State = { books: SAMPLES, readerTheme: "clair" };
const listeners = new Set<() => void>();

function set(next: Partial<State>) {
  state = { ...state, ...next };
  for (const notify of listeners) notify();
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
  };
}

const read = () => state;

export function useLibrary(): State {
  return useSyncExternalStore(subscribe, read, read);
}

export function useBook(id: string | undefined): Book | undefined {
  return useLibrary().books.find((b) => b.id === id);
}

/** Removes a book from the library and returns the way back, for an Undo toast. */
export function removeBook(id: string): () => void {
  const index = state.books.findIndex((b) => b.id === id);
  if (index < 0) return () => {};
  const book = state.books[index];
  set({ books: state.books.filter((b) => b.id !== id) });
  return () => {
    if (state.books.some((b) => b.id === id)) return;
    const books = [...state.books];
    books.splice(Math.min(index, books.length), 0, book);
    set({ books });
  };
}

export function clearSamples() {
  set({ books: [] });
}

export function restoreSamples() {
  set({ books: SAMPLES });
}

export function setReaderTheme(readerTheme: ReaderTheme) {
  set({ readerTheme });
}
