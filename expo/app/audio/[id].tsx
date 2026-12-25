import { useLocalSearchParams } from "expo-router";

import { ProvisionalScreen } from "@/components/lectoria/ProvisionalScreen";

export default function AudioPlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <ProvisionalScreen
      title="Lecteur audio"
      description={`La route du lecteur audio est prête pour le livre ${id ?? ""}. Le moteur audio sera ajouté à une étape suivante.`}
    />
  );
}
