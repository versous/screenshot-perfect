import { View } from "react-native";

import { Icon } from "./Icon";
import { PrimaryButton } from "./PrimaryButton";
import { T } from "./T";

type Props = {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
};

export function EmptyState({ title, description, actionLabel, onAction }: Props) {
  return (
    <View className="items-center justify-center gap-item px-margin py-pause">
      <View className="h-[64px] w-[64px] items-center justify-center rounded-card border-2 border-ink bg-secondary">
        <Icon name="books.vertical" size={30} />
      </View>
      <T variant="title" accessibilityRole="header" className="text-center">
        {title}
      </T>
      {description ? (
        <T variant="body" className="max-w-[420px] text-center text-muted-foreground">
          {description}
        </T>
      ) : null}
      {actionLabel && onAction ? <PrimaryButton label={actionLabel} onPress={onAction} /> : null}
    </View>
  );
}
