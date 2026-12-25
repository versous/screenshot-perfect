import type { ReactNode } from "react";

import { SectionTitle } from "./Controls";

export function SectionHeader({ title, action }: { title: string; action?: ReactNode }) {
  return <SectionTitle action={action}>{title}</SectionTitle>;
}
