import { palette, space } from "./theme";
import { radius } from "./radius";

export const lectoriaColors = palette;

export const lectoriaTypography = {
  families: {
    display: "BricolageGrotesque_800ExtraBold",
    regular: "DMSans_400Regular",
    medium: "DMSans_500Medium",
    bold: "DMSans_700Bold",
  },
  sizes: {
    display: 34,
    title: 22,
    heading: 17,
    body: 15,
    caption: 13,
  },
} as const;

export const lectoriaSpacing = space;
export const lectoriaRadius = radius;

export const lectoriaBorders = {
  width: 2,
  hairline: 1,
} as const;

export const lectoriaShadows = {
  small: { depth: 3, borderWidth: 2 },
  card: { depth: 4, borderWidth: 2 },
} as const;
