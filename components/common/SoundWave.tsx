import { useAppTheme } from "@/hooks/use-theme-color";
import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";

type Theme = ReturnType<typeof useAppTheme>["theme"];

type SoundWaveProps = {
  active: boolean;
  theme: Theme;
  barCount?: number;
  height?: number;
  barWidth?: number;
  gap?: number;
  /** Optional live amplitude (0..1), e.g. from audio metering. Scales the whole wave. */
  intensity?: SharedValue<number>;
};

// Deterministic pseudo-random in [0, 1) so each bar has a stable, organic rhythm.
const seeded = (n: number) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

type BarProps = {
  index: number;
  count: number;
  active: boolean;
  color: string;
  barWidth: number;
  minHeight: number;
  maxHeight: number;
  reduceMotion: boolean;
  intensity?: SharedValue<number>;
};

function Bar({
  index,
  count,
  active,
  color,
  barWidth,
  minHeight,
  maxHeight,
  reduceMotion,
  intensity,
}: BarProps) {
  const level = useSharedValue(0);

  // Bell-shaped envelope: centre bars are taller, edges taper off.
  const envelope = 0.3 + 0.7 * Math.sin((Math.PI * (index + 0.5)) / count);

  useEffect(() => {
    if (active && reduceMotion) {
      level.value = withTiming(0.6, { duration: 200 });
    } else if (active) {
      const steps = Array.from({ length: 4 }, (_, k) =>
        withTiming(0.2 + seeded(index * 7 + k * 13) * 0.8, {
          duration: 240 + seeded(index * 3 + k * 5) * 380,
          easing: Easing.inOut(Easing.quad),
        }),
      );
      level.value = withDelay(
        (index % 6) * 40,
        withRepeat(withSequence(...steps), -1, true),
      );
    } else {
      cancelAnimation(level);
      level.value = withTiming(0, {
        duration: 350,
        easing: Easing.out(Easing.cubic),
      });
    }
    return () => cancelAnimation(level);
  }, [active, reduceMotion, index, level]);

  const style = useAnimatedStyle(() => {
    const amp = intensity ? intensity.value : 1;
    return {
      height:
        minHeight + (maxHeight - minHeight) * envelope * level.value * amp,
      opacity: interpolate(level.value, [0, 1], [0.35, 1]),
    };
  });

  return (
    <Animated.View
      style={[
        {
          width: barWidth,
          borderRadius: barWidth / 2,
          backgroundColor: color,
          minHeight,
        },
        style,
      ]}
    />
  );
}

export default function SoundWave({
  active,
  theme,
  barCount = 28,
  height = 64,
  barWidth = 4,
  gap = 4,
  intensity,
}: SoundWaveProps) {
  const reduceMotion = useReducedMotion();

  return (
    <View
      style={[styles.container, { height, gap }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel="Audio waveform"
    >
      {Array.from({ length: barCount }).map((_, i) => (
        <Bar
          key={i}
          index={i}
          count={barCount}
          active={active}
          color={theme.primary}
          barWidth={barWidth}
          minHeight={barWidth}
          maxHeight={height}
          reduceMotion={reduceMotion}
          intensity={intensity}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
});
