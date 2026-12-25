import type { SFSymbol } from "sf-symbols-typescript";

import { NBButton } from "./Button";

type Props = {
  label: string;
  onPress: () => void;
  icon?: SFSymbol;
  disabled?: boolean;
  loading?: boolean;
};

export function SecondaryButton(props: Props) {
  return <NBButton {...props} tone="card" />;
}
