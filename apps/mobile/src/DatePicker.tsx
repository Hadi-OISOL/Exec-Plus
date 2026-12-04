/* Use case: Lets people pick a calendar day on the phone without typing YYYY-MM-DD.
What it does: Shows the chosen day in a field and opens a month calendar with month and year steps, a today marker, optional earliest and latest days, clear, and spoken labels for every day. */

import { useState } from "react";
import { Modal, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { addMonths, compareDays, formatDay, monthGrid, parseDay, weekdayOf } from "./date-values";
import { color, font, space } from "./theme";
import { Button, s } from "./ui";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function todayText() {
  const now = new Date();
  return formatDay({ year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() });
}

export function DatePicker({
  label,
  value,
  onChange,
  min,
  max,
  help,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  help?: string;
}) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const today = todayText();
  const start = parseDay(value) ?? parseDay(today)!;
  const [shown, setShown] = useState({ year: start.year, month: start.month });
  const grid = monthGrid(shown.year, shown.month);
  const step = (count: number) => {
    const next = addMonths({ ...shown, day: 1 }, count);
    setShown({ year: next.year, month: next.month });
  };
  const show = () => {
    const at = parseDay(value) ?? parseDay(today)!;
    setShown({ year: at.year, month: at.month });
    setOpen(true);
  };

  return (
    <View style={{ marginBottom: space(1) }}>
      <Text style={s.label}>{label}</Text>
      <Pressable
        onPress={show}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value || "no date chosen"}`}
        accessibilityHint="Opens a calendar"
        style={({ pressed }) => [s.input, { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, pressed && { backgroundColor: color.surfaceHover }]}
      >
        <Text style={{ fontFamily: font.mono, fontSize: 16, color: value ? color.text : color.textMuted }}>{value || "Choose a date"}</Text>
        <Text style={{ color: color.primaryText, fontSize: 16 }}>▦</Text>
      </Pressable>
      {help ? <Text style={[s.muted, { fontSize: 12, marginTop: space(1) }]}>{help}</Text> : null}
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={{ flex: 1, backgroundColor: color.scrim }} onPress={() => setOpen(false)} accessibilityLabel="Close calendar" />
        <View style={{ backgroundColor: color.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space(5), paddingBottom: insets.bottom + space(5), gap: space(3) }}>
          <Text style={{ fontFamily: font.serif, fontSize: 20, color: color.text }} accessibilityRole="header">
            {label}
          </Text>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Step glyph="«" label="Previous year" onPress={() => step(-12)} />
            <Step glyph="‹" label="Previous month" onPress={() => step(-1)} />
            <Text style={{ flex: 1, textAlign: "center", fontFamily: font.serif, fontSize: 18, color: color.text }} accessibilityLiveRegion="polite">
              {MONTHS[shown.month - 1]} {shown.year}
            </Text>
            <Step glyph="›" label="Next month" onPress={() => step(1)} />
            <Step glyph="»" label="Next year" onPress={() => step(12)} />
          </View>
          <View style={{ flexDirection: "row" }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {WEEKDAYS.map((d) => (
              <Text key={d} style={{ width: `${100 / 7}%`, textAlign: "center", fontFamily: font.mono, fontSize: 11, color: color.textMuted }}>
                {d.slice(0, 2).toUpperCase()}
              </Text>
            ))}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {grid.map((day, i) => {
              if (day === null) return <View key={`blank-${i}`} style={{ width: `${100 / 7}%`, height: 44 }} />;
              const text = formatDay({ year: shown.year, month: shown.month, day });
              const off = (min && compareDays(text, min) < 0) || (max && compareDays(text, max) > 0);
              const chosen = text === value;
              const isToday = text === today;
              const weekday = WEEKDAYS[weekdayOf(shown.year, shown.month, day)];
              return (
                <Pressable
                  key={text}
                  disabled={!!off}
                  onPress={() => {
                    onChange(text);
                    setOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${weekday} ${day} ${MONTHS[shown.month - 1]} ${shown.year}${isToday ? ", today" : ""}`}
                  accessibilityState={{ selected: chosen, disabled: !!off }}
                  style={{ width: `${100 / 7}%`, height: 44, alignItems: "center", justifyContent: "center" }}
                >
                  <View
                    style={{
                      width: 40,
                      height: 40,
                      borderRadius: 20,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: chosen ? color.field : "transparent",
                      borderWidth: isToday && !chosen ? 1.5 : 0,
                      borderColor: color.primaryText,
                    }}
                  >
                    <Text style={{ fontSize: 15, color: chosen ? color.onField : off ? color.border : color.text, fontWeight: chosen || isToday ? "700" : "400" }}>{day}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
          <View style={{ flexDirection: "row", gap: space(2) }}>
            <Button
              kind="secondary"
              label="Today"
              style={{ flex: 1 }}
              disabled={(!!min && compareDays(today, min) < 0) || (!!max && compareDays(today, max) > 0)}
              onPress={() => {
                onChange(today);
                setOpen(false);
              }}
            />
            <Button
              kind="ghost"
              label="Clear"
              style={{ flex: 1 }}
              onPress={() => {
                onChange("");
                setOpen(false);
              }}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

function Step({ glyph, label, onPress }: { glyph: string; label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? color.surfaceHover : "transparent" })}
    >
      <Text style={{ fontSize: 22, color: color.primaryText }}>{glyph}</Text>
    </Pressable>
  );
}
