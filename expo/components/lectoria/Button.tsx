import { ActivityIndicator } from "react-native";
import type { SFSymbol } from "sf-symbols-typescript";

import { useThemeColors } from "@/lib/theme";
import { cn } from "@/lib/utils";

import { Block, type BlockTone } from "./Block";
import { Icon } from "./Icon";
import { T } from "./T";

type ButtonProps = {
  label: string;
  onPress: () => void;
  /** `sun` is the primary action; `card` the secondary one. */
  tone?: BlockTone;
  icon?: SFSymbol;
  disabled?: boolean;
  loading?: boolean;
  outerClassName?: string;
};

/** Primary and secondary buttons. States: normal, pressed (stamped), disabled (flat, dimmed), loading. */
export function NBButton({ label, onPress, tone = "sun", icon, disabled, loading, outerClassName }: ButtonProps) {
  const c = useThemeColors();
  const onInk = tone === "ink";
  const onSurface = tone === "card" || tone === "ground";
  const text = onInk ? "text-background" : onSurface ? "text-foreground" : "text-on-accent";
  const iconTone = onInk ? "paper" : onSurface ? "ink" : "onAccent";
  return (
    <Block
      tone={tone}
      corner="control"
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityLabel={label}
      outerClassName={outerClassName}
      className="min-h-[48px] flex-row items-center justify-center gap-stack px-inset py-[10px]"
    >
      {loading ? (
        <ActivityIndicator color={onInk ? c.background : onSurface ? c.foreground : c.onAccent} />
      ) : icon ? (
        <Icon name={icon} size={20} tone={iconTone} />
      ) : null}
      <T variant="heading" className={cn("text-[16px]", text)} numberOfLines={1}>
        {label}
      </T>
    </Block>
  );
}

type IconButtonProps = {
  icon: SFSymbol;
  label: string;
  onPress: () => void;
  tone?: BlockTone;
  depth?: number;
  disabled?: boolean;
};

export function IconButton({ icon, label, onPress, tone = "card", depth = 3, disabled }: IconButtonProps) {
  const onSurface = tone === "card" || tone === "ground";
  return (
    <Block
      tone={tone}
      corner="control"
      depth={depth}
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      className="h-[44px] w-[44px] items-center justify-center"
    >
      <Icon name={icon} size={22} tone={onSurface ? "ink" : "onAccent"} />
    </Block>
  );
}
