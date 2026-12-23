# Lectoria roadmap

Done: launch screen, Accueil, Bibliothèque (grid, search, format filters, sort, collections, categories, book menu, empty states), Recherche, Profil, book page, design system parts in `expo/components/lectoria`.

Done (master prompt, mission 1, part): library saved on the device (books, files, progress kept apart), empty at first launch, example books on request only, home without invented statistics and translated (fr/en), import rules and file metadata reading (logic only, tested).

Still open for mission 1: import screen, book editing, grid/list toggle, collection creation, first-launch presentation, language choice in Profil, translating Bibliothèque/Recherche/Profil/book page/tab bar through `lib/i18n`, architecture and technical limits note for Marcus.

Next, in the brief's order, all with the same design system:
- Import flow: file choice, metadata analysis, review and edit, confirmation (never blocked by missing metadata)
- Digital reader (EPUB/PDF) with settings panel, bookmarks, highlights, notes, in-book search; light, dark and sepia
- CBZ reader with page navigation
- Audio player: 15 s skips, speed 0.5x to 2x, chapters, sleep timer, audio bookmarks, equalizer slot
- Ebook/audio pairing screen (manual, separate progress)
- Premium screen with price placeholder, then account creation and attaching the local library
- Design system reference screen showing every part and state
- Collections: create and add a book; settings rows for language and theme
