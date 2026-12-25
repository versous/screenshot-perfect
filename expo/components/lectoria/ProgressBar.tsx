import type { Tone } from "@/lib/catalog";

import { ProgressBar as BookProgressBar } from "./Book";

type Props = {
  value: number;
  tone?: Tone | "ink";
  label?: string;
  className?: string;
};

export function ProgressBar(props: Props) {
  return <BookProgressBar {...props} />;
}
