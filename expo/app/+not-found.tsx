import { Link, Stack } from "expo-router";
import { Pressable, View } from "react-native";

import { T } from "@/components/lectoria/T";

export default function NotFoundScreen() {
  return (
    <>
      <Stack.Screen options={{ title: "Page introuvable" }} />
      <View className="flex-1 items-center justify-center bg-background p-6">
        <T variant="title" accessibilityRole="header" className="mb-4 text-center">
          Page introuvable
        </T>
        <Link href="/" asChild>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Retour à l’accueil"
            className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control border-2 border-ink bg-sun px-4"
          >
            <T variant="strong">Retour à l’accueil</T>
          </Pressable>
        </Link>
      </View>
    </>
  );
}
