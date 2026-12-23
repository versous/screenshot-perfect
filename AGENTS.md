
## Lectoria mobile app (expo/)
- Screens are built from the parts in `expo/components/lectoria` (Block, NBButton, IconButton, BookCover, FormatBadge, ProgressBar, Chip, SearchField, ActionSheet, T, Icon); add a new part there instead of styling a screen ad hoc. Why: one design system across every screen.
- Tabs use JS `Tabs` with the custom `TabBar` on every platform, not `NativeTabs`. Why: the brief requires a fixed, outlined, labelled bar in the app's own style.
- NativeWind classes go on a plain `View` inside an `Animated.View`, never on the animated view itself. Why: classes on Reanimated views lose their layout in the web preview.
- Library filtering, sorting and search live in `expo/lib/catalog.ts` (no react-native imports) with tests in `catalog.test.ts`, run with `bun test` from `expo/`. Why: rules stay testable.
- Library state is the in-memory store in `expo/lib/library.ts` with sample books. Why: prototype stage; real file import and on-device storage come with the import flow.
