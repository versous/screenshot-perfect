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

## Marcus's 13 prompts (received 24 Dec), in his order. Each ends with a report: files, tests, Android result.
1. Foundations and design system: mostly exists in `expo/components/lectoria`; still missing named parts (modal, EmptyState, LoadingState, ErrorState) and the reference screen
2. Navigation: tabs done; prepare routes for reader, audio player, collections, settings, Premium, account, each clearly marked provisional
3. Home: header with profile and import shortcuts, resume card opening the right reader, statistics from real data only, loading-error state
4. Library: filters add En cours / Terminés / Non commencés, sort adds last read and progress, grid/list, delete asks confirmation and never deletes the original file without an explicit choice
5. Search: suggestions while typing, advanced filters, grid or list results
6. Book page: series, import date, file size, real actions only (no Lire button without a readable file), pair an audio file
7. Import: in progress this turn (two options, analysis, review, confirmation, error cases)
8. EPUB/PDF reader  9. Audio player with mini player  10. Profile and settings (language, theme, storage)
11. Collections (create, rename, colour, description, add/remove books)  12. Premium and account screens (no fake backend, no fake payment)
13. Finish pass and Android quality report
