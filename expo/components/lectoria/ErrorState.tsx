import { View } from "react-native";

import { Icon } from "./Icon";
import { SecondaryButton } from "./SecondaryButton";
import { T } from "./T";

export function ErrorState({ title = "Impossible de continuer", message, onRetry }: { title?: string; message: string; onRetry?: () => void }) {
  return (
    <View className="rounded-card border-2 border-destructive bg-card p-inset">
      <View className="flex-row items-start gap-item">
        <Icon name="exclamationmark.triangle.fill" size={24} tone="destructive" />
        <View className="flex-1 gap-stack">
          <T variant="heading" accessibilityRole="header" className="text-destructive">
            {title}
          </T>
          <T variant="body" className="text-foreground">
            {message}
          </T>
          {onRetry ? <SecondaryButton label="Réessayer" onPress={onRetry} /> : null}
        </View>
      </View>
    </View>
  );
}
