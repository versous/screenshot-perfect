import { router } from "expo-router";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "./Button";
import { EmptyState } from "./EmptyState";
import { T } from "./T";

export function ProvisionalScreen({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <View className="flex-row items-center gap-item px-margin pb-item">
        <IconButton
          icon="chevron.left"
          label="Retour"
          tone="card"
          onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))}
        />
        <T variant="title" numberOfLines={1} className="flex-1">
          {title}
        </T>
      </View>
      <View className="flex-1 justify-center">
        <EmptyState
          title="Écran en préparation"
          description={description}
          actionLabel="Retour à l’accueil"
          onAction={() => router.replace("/")}
        />
      </View>
    </View>
  );
}
