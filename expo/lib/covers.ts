import { resolveStored } from "./import/device";

// Covers of the example books, bundled with the app. A book stores `sample:<name>`; imported books store a file or data URI.
const SAMPLE_COVERS: Record<string, number> = {
  "monte-cristo": require("../assets/covers/monte-cristo.jpg"),
  "vingt-mille-lieues": require("../assets/covers/vingt-mille-lieues.jpg"),
  lupin: require("../assets/covers/lupin.jpg"),
  "tour-du-monde": require("../assets/covers/tour-du-monde.jpg"),
  horla: require("../assets/covers/horla.jpg"),
  candide: require("../assets/covers/candide.jpg"),
};

/** What `expo-image` should draw for a stored cover, or undefined when the drawn replacement cover is needed. */
export function coverSource(cover: string | null): number | { uri: string } | undefined {
  if (!cover) return undefined;
  if (cover.startsWith("sample:")) return SAMPLE_COVERS[cover.slice(7)];
  return { uri: resolveStored(cover) };
}
