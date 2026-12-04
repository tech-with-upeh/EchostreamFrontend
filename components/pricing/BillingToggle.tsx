import type { BillingInterval } from "@/constants/plans";
import type { Theme } from "@/constants/theme";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

type Props = {
  value: BillingInterval;
  onChange: (value: BillingInterval) => void;
  theme: Theme;
  disabled?: boolean;
};

const OPTIONS: { value: BillingInterval; label: string; hint: string }[] = [
  { value: "month", label: "Monthly", hint: "Billed monthly" },
  { value: "year", label: "Yearly", hint: "Billed once a year" },
];

export default function BillingToggle({
  value,
  onChange,
  theme,
  disabled,
}: Props) {
  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.surfaceVariant, borderColor: theme.outline },
      ]}
    >
      {OPTIONS.map((option) => {
        const active = option.value === value;

        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityState={{ selected: active, disabled }}
            disabled={disabled}
            onPress={() => onChange(option.value)}
            style={[
              styles.option,
              active && {
                backgroundColor: theme.primary,
              },
            ]}
          >
            <Text
              style={[
                styles.label,
                {
                  color: active ? theme.buttonText : theme.onSurfaceVariant,
                },
              ]}
            >
              {option.label}
            </Text>
            <Text
              style={[
                styles.hint,
                {
                  color: active
                    ? `${theme.buttonText}B3`
                    : theme.onSurfaceVariant,
                  opacity: active ? 1 : 0.7,
                },
              ]}
            >
              {option.hint}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignSelf: "center",
    padding: 4,
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
  },
  option: {
    minWidth: 118,
    minHeight: 52,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: "700",
  },
  hint: {
    fontSize: 10,
    marginTop: 2,
  },
});
