/* Use case: Shared building blocks for the Osalytix phone app screens.
What it does: Provides the receipt-style kit (screen frame, buttons, inputs, receipts with a torn edge, stamps, chips, segmented choices, list rows, notices, empty states, exact tables and bars) plus small loading and motion helpers. */

import { ReactNode, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  LayoutAnimation,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { color, font, space } from "./theme";

export const why = (cause: unknown, fallback: string) => (cause instanceof Error && cause.message ? cause.message : fallback);

export function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduced).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduced);
    return () => sub.remove();
  }, []);
  return reduced;
}

export function useLoad<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setData(null);
    setError("");
    load()
      .then((value) => live && setData(value))
      .catch((cause) => live && setError(why(cause, "Could not load this view.")));
    return () => {
      live = false;
    };
  }, [...deps, tick]);
  return { data, error, setData, reload: () => setTick((n) => n + 1) };
}

export function Appear({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: ViewStyle }) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return value.setValue(1);
    Animated.timing(value, { toValue: 1, duration: 260, delay, useNativeDriver: true }).start();
  }, [reduced]);
  return (
    <Animated.View
      style={[style, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

export function Screen({
  title,
  kicker,
  onBack,
  right,
  children,
  scroll = true,
}: {
  title: string;
  kicker?: string;
  onBack?: () => void;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
}) {
  const body = scroll ? (
    <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
      {children}
    </ScrollView>
  ) : (
    <View style={[s.body, { flex: 1 }]}>{children}</View>
  );
  return (
    <SafeAreaView style={s.safe} edges={["top"]}>
      <View style={s.header}>
        <View style={s.headerRow}>
          {onBack ? (
            <Pressable
              onPress={onBack}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={({ pressed }) => [s.backButton, pressed && { backgroundColor: color.fieldSoft }]}
            >
              <Text style={s.back}>‹ Back</Text>
            </Pressable>
          ) : (
            <Brand />
          )}
          {right}
        </View>
        {kicker ? <Text style={s.kicker}>{kicker.toUpperCase()}</Text> : null}
        <Text style={s.title} numberOfLines={2} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <View style={s.paper}>{body}</View>
    </SafeAreaView>
  );
}

export function Brand({ size = 16 }: { size?: number }) {
  return (
    <Text style={[s.brand, { fontSize: size }]} accessibilityLabel="Osalytix">
      <Text style={[s.brandMark, { fontSize: size + 4 }]}>O</Text> Osalytix
    </Text>
  );
}

export function Button({
  label,
  onPress,
  kind = "primary",
  busy,
  disabled,
  style,
  hint,
}: {
  label: string;
  onPress: () => void;
  kind?: "primary" | "secondary" | "ghost" | "danger";
  busy?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
  hint?: string;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      onPress={off ? undefined : onPress}
      style={({ pressed }) => [
        s.button,
        kind === "primary" && s.primary,
        kind === "secondary" && s.secondary,
        kind === "ghost" && s.ghost,
        kind === "danger" && s.dangerButton,
        pressed && !off && { transform: [{ translateY: 1 }], opacity: 0.88 },
        off && { opacity: 0.5 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === "primary" ? color.onSignal : color.primaryText} />
      ) : (
        <Text
          style={[
            s.buttonText,
            kind === "secondary" && { color: color.primaryText },
            kind === "ghost" && { color: color.primaryText },
            kind === "danger" && { color: color.danger },
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

export function Field({ label, help, ...props }: TextInputProps & { label: string; help?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: space(1) }}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        placeholderTextColor={color.textMuted}
        accessibilityLabel={label}
        accessibilityHint={help}
        {...props}
        style={[s.input, focused && { borderColor: color.primaryText }, props.multiline && { minHeight: 88, textAlignVertical: "top" }, props.style]}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
      />
      {help ? <Text style={[s.muted, { fontSize: 12, marginTop: space(1) }]}>{help}</Text> : null}
    </View>
  );
}

export function Card({ children, style, tone }: { children: ReactNode; style?: ViewStyle; tone?: "field" }) {
  return <View style={[s.card, tone === "field" && s.cardField, style]}>{children}</View>;
}

export function Stamp({ label, tone = "field" }: { label: string; tone?: "field" | "saffron" | "danger" | "muted" }) {
  const ink = tone === "saffron" ? color.primaryText : tone === "danger" ? color.danger : tone === "muted" ? color.textMuted : color.primaryText;
  return (
    <Text style={[s.stamp, { color: ink, borderColor: ink }]} accessibilityLabel={`Status: ${label}`}>
      {label.toUpperCase()}
    </Text>
  );
}

export function TornEdge({ fill = color.surface }: { fill?: string }) {
  const teeth = 24;
  const d = Array.from({ length: teeth }, (_, i) => `L${(i + 0.5) * (100 / teeth)} 6 L${(i + 1) * (100 / teeth)} 0`).join(" ");
  return (
    <Svg width="100%" height={6} viewBox="0 0 100 6" preserveAspectRatio="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={`M0 0 ${d} Z`} fill={fill} />
    </Svg>
  );
}

export function Receipt({
  title,
  children,
  stamp,
  stampTone,
  kicker,
  footer,
}: {
  title: string;
  children: ReactNode;
  stamp?: string;
  stampTone?: "field" | "saffron" | "danger" | "muted";
  kicker?: string;
  footer?: string;
}) {
  return (
    <View style={s.receiptWrap}>
      <View style={s.receipt}>
        {kicker ? <Text style={s.receiptKicker}>{kicker.toUpperCase()}</Text> : null}
        <View style={s.receiptHead}>
          <Text style={s.receiptTitle} accessibilityRole="header">
            {title}
          </Text>
          {stamp ? <Stamp label={stamp} tone={stampTone} /> : null}
        </View>
        <View style={s.dash} />
        {children}
        {footer ? (
          <>
            <View style={s.dash} />
            <Text style={s.receiptFooter}>{footer.toUpperCase()}</Text>
          </>
        ) : null}
      </View>
      <TornEdge />
    </View>
  );
}

export function Line({ label, value, strong }: { label: string; value: unknown; strong?: boolean }) {
  return (
    <View style={s.line} accessible accessibilityLabel={`${label}: ${exact(value)}`}>
      <Text style={[s.lineLabel, strong && { fontWeight: "700" }]} numberOfLines={2}>
        {label}
      </Text>
      <Text style={[s.lineValue, strong && { fontWeight: "700", fontSize: 15 }]}>{exact(value)}</Text>
    </View>
  );
}

export function Figure({ label, value, unit, size = 34 }: { label?: string; value: unknown; unit?: string | null; size?: number }) {
  return (
    <View accessible accessibilityLabel={`${label ? label + ": " : ""}${exact(value)}${unit ? " " + unit : ""}`}>
      {label ? <Text style={s.figureLabel}>{label}</Text> : null}
      <Text style={[s.figure, { fontSize: size, lineHeight: size * 1.15 }]} adjustsFontSizeToFit numberOfLines={1}>
        {exact(value)}
        {unit ? <Text style={{ fontSize: Math.max(14, size * 0.45), color: color.primaryText }}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

export function Chip({
  label,
  onPress,
  active,
  disabled,
}: {
  label: string;
  onPress?: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      hitSlop={4}
      style={({ pressed }) => [s.chip, active && s.chipActive, pressed && !active && { backgroundColor: color.surfaceHover }, disabled && { opacity: 0.5 }]}
    >
      <Text style={[s.chipText, active && { color: color.onField }]} numberOfLines={2}>
        {active ? "✓ " : ""}
        {label}
      </Text>
    </Pressable>
  );
}

export function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={{ gap: space(1.5) }}>
      {label ? <Text style={s.label}>{label}</Text> : null}
      <View style={s.segment} accessibilityRole="radiogroup" accessibilityLabel={label}>
        {options.map(([key, text]) => {
          const on = key === value;
          return (
            <Pressable
              key={key}
              onPress={() => onChange(key)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              style={[s.segmentItem, on && s.segmentOn]}
            >
              <Text style={[s.segmentText, on && { color: color.onField }]} numberOfLines={1}>
                {text}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Pick({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: string[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <View style={{ gap: space(1.5) }}>
      <Text style={s.label}>{label}</Text>
      <View style={s.row}>
        {options.map((o) => (
          <Chip key={o} label={o} active={o === value} onPress={() => onChange(o)} />
        ))}
      </View>
    </View>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      style={s.toggle}
    >
      <View style={[s.box, value && s.boxOn]}>{value ? <Text style={{ color: color.onField, fontWeight: "900" }}>✓</Text> : null}</View>
      <Text style={[s.p, { flex: 1 }]}>{label}</Text>
    </Pressable>
  );
}

export function ListItem({
  title,
  hint,
  meta,
  onPress,
  right,
}: {
  title: string;
  hint?: string;
  meta?: string;
  onPress?: () => void;
  right?: ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      style={({ pressed }) => [s.listItem, pressed && { backgroundColor: color.surfaceHover }]}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={s.listTitle} numberOfLines={2}>
          {title}
        </Text>
        {hint ? (
          <Text style={s.muted} numberOfLines={2}>
            {hint}
          </Text>
        ) : null}
        {meta ? <Text style={s.meta}>{meta}</Text> : null}
      </View>
      {right ?? (onPress ? <Text style={s.chevron}>›</Text> : null)}
    </Pressable>
  );
}

export function Disclosure({ title, children, initiallyOpen = false }: { title: string; children: ReactNode; initiallyOpen?: boolean }) {
  const [open, setOpen] = useState(initiallyOpen);
  const reduced = useReducedMotion();
  return (
    <View style={s.disclosure}>
      <Pressable
        onPress={() => {
          if (!reduced) LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setOpen(!open);
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={s.disclosureHead}
      >
        <Text style={s.disclosureTitle}>{title}</Text>
        <Text style={{ color: color.primaryText, fontSize: 16 }}>{open ? "▾" : "▸"}</Text>
      </Pressable>
      {open ? <View style={{ paddingBottom: space(3), gap: space(3) }}>{children}</View> : null}
    </View>
  );
}

export function Notice({ text, tone = "info" }: { text: string; tone?: "info" | "success" | "error" }) {
  if (!text) return null;
  const bar = tone === "error" ? color.danger : tone === "success" ? color.primaryText : color.signal;
  return (
    <View style={[s.notice, { borderLeftColor: bar }]} accessibilityRole={tone === "error" ? "alert" : undefined} accessibilityLiveRegion="polite">
      <Text style={[s.p, tone === "error" && { color: color.danger, fontWeight: "600" }]}>{text}</Text>
    </View>
  );
}

export function Empty({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={s.empty}>
      <Text style={s.emptyMark} accessibilityElementsHidden>
        ¶
      </Text>
      <Text style={s.emptyTitle}>{title}</Text>
      {text ? <Text style={[s.muted, { textAlign: "center" }]}>{text}</Text> : null}
      {action && onAction ? <Button kind="secondary" label={action} onPress={onAction} style={{ marginTop: space(2), alignSelf: "stretch" }} /> : null}
    </View>
  );
}

export function Loading({ label }: { label: string }) {
  return (
    <View style={{ paddingVertical: space(10), alignItems: "center", gap: space(3) }} accessibilityLiveRegion="polite">
      <ActivityIndicator color={color.primaryText} size="large" />
      <Text style={[s.muted, { textAlign: "center" }]}>{label}</Text>
    </View>
  );
}

export function ErrorText({ text }: { text: string }) {
  return <Notice text={text} tone="error" />;
}

export function H({ children }: { children: ReactNode }) {
  return (
    <Text style={s.h} accessibilityRole="header">
      {children}
    </Text>
  );
}

export function Kicker({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[s.sectionKicker, style]}>{typeof children === "string" ? children.toUpperCase() : children}</Text>;
}

export function P({ children, muted }: { children: ReactNode; muted?: boolean }) {
  return <Text style={muted ? s.muted : s.p}>{children}</Text>;
}

export function Lines({ items }: { items?: string[] | null }) {
  return <>{(items ?? []).map((line, i) => <P key={`${i}-${line}`} muted>{line}</P>)}</>;
}

export function when(value: string | null | undefined) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function raw(value: unknown) {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

export function exact(value: unknown) {
  if (value === null || value === undefined || value === "") return "—";
  const text = String(value);
  if (!/^-?\d+(\.\d+)?$/.test(text)) return text;
  const [whole, part] = text.split(".");
  const grouped = whole.replace(/^-/, "").length > 4 ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") : whole;
  const trimmed = part ? part.replace(/0+$/, "") : "";
  return trimmed ? `${grouped}.${trimmed}` : grouped;
}

export function Bars({ rows, unit }: { rows: { label: string; value: unknown }[]; unit?: string | null }) {
  const values = rows.map((r) => Number(r.value)).filter(Number.isFinite);
  const max = Math.max(...values.map(Math.abs), 0) || 1;
  return (
    <View style={{ gap: space(2.5), marginTop: space(2) }} accessibilityLabel="Bar chart">
      {rows.slice(0, 12).map((row, i) => {
        const v = Number(row.value);
        const width = Number.isFinite(v) ? `${Math.max(2, (Math.abs(v) / max) * 100)}%` : "0%";
        return (
          <View key={`${row.label}-${i}`} accessible accessibilityLabel={`${row.label}: ${exact(row.value)}${unit ? " " + unit : ""}`}>
            <View style={s.barLabelRow}>
              <Text style={s.barLabel} numberOfLines={1}>
                {row.label}
              </Text>
              <Text style={s.barValue}>
                {exact(row.value)}
                {unit ? ` ${unit}` : ""}
              </Text>
            </View>
            <View style={s.barTrack}>
              <View style={[s.barFill, { width: width as ViewStyle["width"] }, i === 0 && { backgroundColor: color.signal }, v < 0 && { backgroundColor: color.danger }]} />
            </View>
          </View>
        );
      })}
      {rows.length > 12 ? <Text style={s.meta}>SHOWING 12 OF {rows.length}. THE TABLE HAS EVERY ROW.</Text> : null}
    </View>
  );
}

export function Trend({ rows, height = 120 }: { rows: { label: string; value: unknown }[]; height?: number }) {
  const points = rows.map((r) => Number(r.value));
  if (points.length < 2 || points.some((v) => !Number.isFinite(v))) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const d = points.map((v, i) => `${i ? "L" : "M"}${(i / (points.length - 1)) * 100} ${96 - ((v - min) / span) * 92}`).join(" ");
  return (
    <View style={{ marginTop: space(3) }} accessible accessibilityLabel={`Line chart from ${rows[0].label} to ${rows[rows.length - 1].label}`}>
      <Svg width="100%" height={height} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Path d={`${d} L100 100 L0 100 Z`} fill={color.onFieldMuted} opacity={0.35} />
        <Path d={d} stroke={color.primaryText} strokeWidth={2} fill="none" vectorEffect="non-scaling-stroke" />
      </Svg>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={s.meta}>{rows[0].label}</Text>
        <Text style={s.meta}>{rows[rows.length - 1].label}</Text>
      </View>
    </View>
  );
}

const numeric = (cell: unknown) => typeof cell === "number" || (typeof cell === "string" && /^-?\d+(\.\d+)?$/.test(cell));

export function Table({ columns, rows, limit = 50 }: { columns: string[]; rows: unknown[][]; limit?: number }) {
  return (
    <View style={{ marginTop: space(3) }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <View style={[s.tr, { borderBottomColor: color.text, borderBottomWidth: 1.5 }]}>
            {columns.map((c, j) => (
              <Text key={`${c}-${j}`} style={[s.td, s.th, rows[0] && numeric(rows[0][j]) && s.tdNum]} numberOfLines={2}>
                {c}
              </Text>
            ))}
          </View>
          {rows.slice(0, limit).map((row, i) => (
            <View key={i} style={[s.tr, i % 2 === 1 && { backgroundColor: color.surfaceSunken }]}>
              {row.map((cell, j) => (
                <Text key={j} style={[s.td, numeric(cell) && s.tdNum]} numberOfLines={2} selectable>
                  {raw(cell)}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {rows.length > limit ? <Text style={[s.meta, { marginTop: space(2) }]}>SHOWING {limit} OF {rows.length} ROWS</Text> : null}
    </View>
  );
}

const makeStyles = () => StyleSheet.create({
  safe: { flex: 1, backgroundColor: color.field },
  header: { paddingHorizontal: space(5), paddingTop: space(2), paddingBottom: space(5) },
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 },
  brand: { color: color.onField, fontWeight: "700", letterSpacing: 0.3 },
  brandMark: { color: color.signal, fontFamily: font.serif },
  backButton: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: space(2), marginLeft: -space(2), borderRadius: 22 },
  back: { color: color.onFieldMuted, fontSize: 16, fontWeight: "600" },
  kicker: { color: color.onFieldMuted, fontSize: 11, fontWeight: "700", letterSpacing: 1.8, marginTop: space(3) },
  title: { color: color.onField, fontFamily: font.serif, fontSize: 30, lineHeight: 36, marginTop: space(1) },
  paper: { flex: 1, backgroundColor: color.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  body: { padding: space(5), paddingBottom: space(16), gap: space(4) },
  button: { minHeight: 50, borderRadius: 14, paddingHorizontal: space(5), alignItems: "center", justifyContent: "center" },
  primary: { backgroundColor: color.signal, borderBottomWidth: 3, borderBottomColor: color.primaryHover },
  secondary: { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.primaryText },
  ghost: { backgroundColor: "transparent", minHeight: 44, paddingHorizontal: space(3) },
  dangerButton: { backgroundColor: color.surface, borderWidth: 1.5, borderColor: color.danger },
  buttonText: { color: color.onSignal, fontSize: 16, fontWeight: "700", textAlign: "center" },
  label: { color: color.text, fontWeight: "700", marginBottom: space(1.5), fontSize: 14 },
  input: {
    backgroundColor: color.surface,
    borderWidth: 1.5,
    borderColor: color.border,
    borderRadius: 12,
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    minHeight: 48,
    fontSize: 16,
    color: color.text,
  },
  card: { backgroundColor: color.surface, borderRadius: 16, padding: space(4), borderWidth: 1, borderColor: color.border, gap: space(1) },
  cardField: { backgroundColor: color.field, borderColor: color.primaryText },
  receiptWrap: {
    shadowColor: color.shadow,
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  receipt: {
    backgroundColor: color.surface,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
    padding: space(4),
    paddingBottom: space(5),
  },
  receiptKicker: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.4, color: color.primaryText, marginBottom: space(1) },
  receiptHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space(3) },
  receiptTitle: { flex: 1, fontFamily: font.serif, fontSize: 19, color: color.text, lineHeight: 25 },
  receiptFooter: { fontFamily: font.mono, fontSize: 10, letterSpacing: 1.2, color: color.textMuted },
  stamp: {
    borderWidth: 1.5,
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    overflow: "hidden",
    transform: [{ rotate: "-4deg" }],
  },
  dash: { borderBottomWidth: 1, borderStyle: "dashed", borderColor: color.textMuted, marginVertical: space(3), opacity: 0.45 },
  line: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    gap: space(3),
    paddingVertical: space(1.5),
    borderBottomWidth: 1,
    borderBottomColor: color.surfaceHover,
  },
  lineLabel: { flex: 1, color: color.text, fontSize: 14 },
  lineValue: { fontFamily: font.mono, color: color.text, fontSize: 14, textAlign: "right", flexShrink: 1 },
  figureLabel: { color: color.textMuted, fontSize: 13, fontWeight: "600" },
  figure: { fontFamily: font.serif, color: color.primaryText },
  chip: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: space(4),
    paddingVertical: space(2),
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: color.primaryText,
    backgroundColor: color.surface,
    maxWidth: "100%",
  },
  chipActive: { backgroundColor: color.field },
  chipText: { color: color.primaryText, fontWeight: "600", fontSize: 14 },
  segment: { flexDirection: "row", backgroundColor: color.surfaceSunken, borderRadius: 14, padding: 3, gap: 3 },
  segmentItem: { flex: 1, minHeight: 42, borderRadius: 11, alignItems: "center", justifyContent: "center", paddingHorizontal: space(2) },
  segmentOn: { backgroundColor: color.field },
  segmentText: { color: color.primaryText, fontWeight: "700", fontSize: 14 },
  toggle: { flexDirection: "row", alignItems: "center", gap: space(3), minHeight: 48 },
  box: { width: 26, height: 26, borderRadius: 7, borderWidth: 2, borderColor: color.primaryText, alignItems: "center", justifyContent: "center", backgroundColor: color.surface },
  boxOn: { backgroundColor: color.field },
  listItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: space(3),
    minHeight: 60,
    paddingVertical: space(3),
    paddingHorizontal: space(1),
    borderBottomWidth: 1,
    borderBottomColor: color.border,
  },
  listTitle: { color: color.text, fontSize: 16, fontWeight: "600" },
  chevron: { color: color.primaryText, fontSize: 24, fontWeight: "300" },
  meta: { fontFamily: font.mono, fontSize: 11, color: color.textMuted, letterSpacing: 0.4 },
  disclosure: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: color.border },
  disclosureHead: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  disclosureTitle: { color: color.text, fontSize: 15, fontWeight: "700" },
  notice: { backgroundColor: color.surface, borderLeftWidth: 4, borderRadius: 8, padding: space(3) },
  empty: { alignItems: "center", gap: space(2), paddingVertical: space(8), paddingHorizontal: space(4) },
  emptyMark: { fontFamily: font.serif, fontSize: 40, color: color.signal },
  emptyTitle: { fontFamily: font.serif, fontSize: 22, color: color.text, textAlign: "center" },
  sectionKicker: { fontFamily: font.mono, fontSize: 11, letterSpacing: 1.6, color: color.primaryText, marginTop: space(2) },
  muted: { color: color.textMuted, fontSize: 14, lineHeight: 20 },
  p: { color: color.text, fontSize: 15, lineHeight: 22 },
  h: { fontFamily: font.serif, fontSize: 22, color: color.text, marginTop: space(3) },
  error: { color: color.danger, fontWeight: "600", fontSize: 14 },
  barLabelRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 4, gap: space(2) },
  barLabel: { flex: 1, color: color.text, fontSize: 13 },
  barValue: { fontFamily: font.mono, color: color.text, fontSize: 13 },
  barTrack: { height: 10, backgroundColor: color.surfaceSunken, borderRadius: 5, overflow: "hidden" },
  barFill: { height: 10, backgroundColor: color.field, borderRadius: 5 },
  tr: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: color.border },
  td: { width: 124, paddingVertical: space(2), paddingHorizontal: space(1.5), fontFamily: font.mono, fontSize: 12, color: color.text },
  tdNum: { textAlign: "right" },
  th: { fontFamily: undefined, fontWeight: "700" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space(2) },
});

export const s = makeStyles();

export function restyle() {
  Object.assign(s, makeStyles());
}
