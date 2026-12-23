import { Text, type TextProps } from "react-native";

import { cn } from "@/lib/utils";

const variants = {
  display: "font-display text-[34px] leading-[40px] text-foreground",
  title: "font-display text-[22px] leading-[27px] text-foreground",
  heading: "font-sans-bold text-[17px] leading-[22px] text-foreground",
  body: "font-sans text-[15px] leading-[21px] text-foreground",
  strong: "font-sans-bold text-[15px] leading-[21px] text-foreground",
  caption: "font-sans-medium text-[13px] leading-[18px] text-muted-foreground",
};

export type TProps = TextProps & { variant?: keyof typeof variants };

/** Lectoria's type scale: Bricolage Grotesque for display and titles, DM Sans for everything read. */
export function T({ variant = "body", className, ...props }: TProps) {
  return <Text className={cn(variants[variant], className)} {...props} />;
}
