import { Tabs } from "expo-router/js-tabs";

import { TabBar } from "@/components/lectoria/TabBar";
import { useI18n } from "@/lib/i18n";
import { tabs } from "@/lib/tabs";

export default function TabsLayout() {
  const { t } = useI18n();
  return (
    <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <TabBar {...props} />}>
      {tabs.map((tab) => (
        <Tabs.Screen key={tab.name} name={tab.name} options={{ title: t(tab.title) }} />
      ))}
    </Tabs>
  );
}
