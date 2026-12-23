import { Image } from "expo-image";
import { useEffect, useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { tempo, useReduceMotion } from "@/lib/motion";

import { T } from "./T";

/** Launch screen: the open-book mark is stamped onto the paper, the name rises, then the page lifts away. */
export function Launch() {
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [done, setDone] = useState(false);
  const mark = useSharedValue(reduceMotion ? 1 : 0.6);
  const name = useSharedValue(reduceMotion ? 0 : 18);
  const lift = useSharedValue(0);

  useEffect(() => {
    mark.value = withSpring(1, { dampingRatio: 0.7, duration: tempo.card });
    name.value = withDelay(120, withSpring(0, { dampingRatio: 1, duration: tempo.card }));
    const timer = setTimeout(() => {
      lift.value = withSpring(-height, { dampingRatio: 1, duration: tempo.screen }, (finished) => {
        if (finished) scheduleOnRN(setDone, true);
      });
    }, 1500);
    return () => clearTimeout(timer);
  }, [height, lift, mark, name]);

  const page = useAnimatedStyle(() => ({ transform: [{ translateY: lift.value }] }));
  const markStyle = useAnimatedStyle(() => ({ transform: [{ scale: mark.value }] }));
  const nameStyle = useAnimatedStyle(() => ({ transform: [{ translateY: name.value }] }));

  if (done) return null;

  return (
    <Animated.View accessibilityLabel="Lectoria" style={[StyleSheet.absoluteFill, page]}>
      <View className="flex-1 items-center justify-center bg-background">
        <Animated.View style={markStyle}>
          <View className="overflow-hidden rounded-hero border-2 border-ink">
            <Image source={require("../../assets/logo.png")} style={{ width: 132, height: 132 }} contentFit="cover" />
          </View>
        </Animated.View>
        <Animated.View style={[{ alignItems: "center", marginTop: 32 }, nameStyle]}>
          <T className="font-display text-[44px] leading-[52px] text-foreground">Lectoria</T>
          <T variant="strong" className="mt-inline text-muted-foreground">
            Read it. Hear it. Live it.
          </T>
        </Animated.View>
      </View>
    </Animated.View>
  );
}
