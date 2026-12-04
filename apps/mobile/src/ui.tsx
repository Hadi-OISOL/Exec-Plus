/* Use case: Shared building blocks for the Osalytix phone app screens.
What it does: Provides the "Ultramarine & Signal" kit (screen frame on the ultramarine field with a white panel, buttons, inputs, cards, answer cards with the trace rule, status pills, the dataset → query → rows trace, chips, segmented choices, list rows, notices, empty states, exact tables and charts) plus small loading and motion helpers. */

import { ReactNode, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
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
import { chartColors, color, font, motion, space } from "./theme";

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

export const easeOut = Easing.bezier(0.22, 1, 0.36, 1);

export function Appear({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: ViewStyle }) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return value.setValue(1);
    Animated.timing(value, { toValue: 1, duration: motion.base, delay, easing: easeOut, useNativeDriver: true }).start();
  }, [reduced]);
  return (
    <Animated.View
      style={[style, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}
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
              <Text style={s.back}>‹  Back</Text>
            </Pressable>
          ) : (
            <Brand />
          )}
          {right}
        </View>
        {kicker ? <Text style={s.kicker}>{kicker}</Text> : null}
        <Text style={s.title} numberOfLines={2} accessibilityRole="header">
          {title}
        </Text>
      </View>
      <View style={s.paper}>{body}</View>
    </SafeAreaView>
  );
}

export function Brand({ size = 17, onDark = true }: { size?: number; onDark?: boolean }) {
  const ring = size + 5;
  return (
    <View style={s.brandRow} accessible accessibilityLabel="Osalytix">
      <View style={[s.brandMark, { width: ring, height: ring, borderRadius: ring / 2 }, !onDark && { borderColor: color.primary }]}>
        <View style={{ width: ring / 2.6, height: ring / 2.6, borderRadius: ring, backgroundColor: color.signal }} />
      </View>
      <Text style={[s.brand, { fontSize: size }, !onDark && { color: color.text }]}>Osalytix</Text>
    </View>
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
        kind === "primary" && pressed && !off && { backgroundColor: color.primaryHover },
        kind === "secondary" && s.secondary,
        kind === "ghost" && s.ghost,
        kind === "danger" && s.dangerButton,
        pressed && !off && kind !== "primary" && { backgroundColor: color.surfaceHover },
        pressed && !off && { transform: [{ scale: 0.98 }] },
        off && { opacity: 0.5 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={kind === "primary" ? color.onPrimary : color.primaryText} />
      ) : (
        <Text
          style={[
            s.buttonText,
            (kind === "secondary" || kind === "ghost") && { color: color.primaryText },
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
      <View style={[s.halo, focused && { borderColor: color.primarySubtle }]}>
        <TextInput
          placeholderTextColor={color.textMuted}
          accessibilityLabel={label}
          accessibilityHint={help}
          {...props}
          style={[s.input, focused && { borderColor: color.primary }, props.multiline && { minHeight: 88, textAlignVertical: "top" }, props.style]}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
        />
      </View>
      {help ? <Text style={[s.muted, { fontSize: 13, marginTop: space(1) }]}>{help}</Text> : null}
    </View>
  );
}

export function Card({ children, style, tone }: { children: ReactNode; style?: ViewStyle; tone?: "field" }) {
  return <View style={[s.card, tone === "field" && s.cardField, style]}>{children}</View>;
}

type Tone = "field" | "saffron" | "danger" | "muted";

const PILL: Record<Tone, { icon: string; ink: () => string; fill: () => string }> = {
  field: { icon: "✓", ink: () => color.success, fill: () => color.successSubtle },
  saffron: { icon: "!", ink: () => color.warning, fill: () => color.warningSubtle },
  danger: { icon: "✕", ink: () => color.danger, fill: () => color.dangerSubtle },
  muted: { icon: "•", ink: () => color.textSecondary, fill: () => color.surfaceSunken },
};

export function Stamp({ label, tone = "field" }: { label: string; tone?: Tone }) {
  const pill = PILL[tone];
  const words = label ? label.charAt(0).toUpperCase() + label.slice(1) : label;
  return (
    <View style={[s.stamp, { backgroundColor: pill.fill() }]} accessible accessibilityLabel={`Status: ${label}`}>
      <Text style={[s.stampIcon, { color: pill.ink() }]}>{pill.icon}</Text>
      <Text style={[s.stampText, { color: pill.ink() }]} numberOfLines={1}>
        {words}
      </Text>
    </View>
  );
}

export function TornEdge(_: { fill?: string }) {
  return null;
}

export function Trace({ steps, onField, style }: { steps: string[]; onField?: boolean; style?: ViewStyle }) {
  const reduced = useReducedMotion();
  const grow = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return grow.setValue(1);
    Animated.timing(grow, { toValue: 1, duration: motion.slow * 2, easing: easeOut, useNativeDriver: false }).start();
  }, [reduced]);
  const line = onField ? color.onFieldMuted : color.primary;
  const ink = onField ? color.onFieldMuted : color.textMuted;
  return (
    <View style={[{ gap: space(1.5) }, style]} accessible accessibilityLabel={`Traced: ${steps.join(", then ")}`}>
      <View style={s.traceTrack}>
        <View style={[s.traceRail, { backgroundColor: onField ? color.fieldSoft : color.primarySubtle }]} />
        <Animated.View
          style={[s.traceRail, { right: undefined, backgroundColor: line, width: grow.interpolate({ inputRange: [0, 1], outputRange: ["0%", "96%"] }) }]}
        />
        <View style={s.traceNodes}>
          {steps.map((step, i) => (
            <View
              key={step}
              style={[
                s.traceNode,
                { borderColor: line, backgroundColor: onField ? color.field : color.surface },
                i === steps.length - 1 && { backgroundColor: color.signal, borderColor: onField ? color.signal : color.primary },
              ]}
            />
          ))}
        </View>
      </View>
      <View style={s.traceNodes}>
        {steps.map((step, i) => (
          <Text
            key={step}
            style={[s.traceLabel, { color: ink }, { textAlign: i === 0 ? "left" : i === steps.length - 1 ? "right" : "center" }]}
            numberOfLines={1}
          >
            {step}
          </Text>
        ))}
      </View>
    </View>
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
  stampTone?: Tone;
  kicker?: string;
  footer?: string;
}) {
  return (
    <View style={s.receiptWrap}>
      <View style={s.receipt}>
        {kicker ? <Text style={s.receiptKicker}>{kicker}</Text> : null}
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
            <Text style={s.receiptFooter}>{footer}</Text>
          </>
        ) : null}
      </View>
    </View>
  );
}

export function Line({ label, value, strong }: { label: string; value: unknown; strong?: boolean }) {
  return (
    <View style={s.line} accessible accessibilityLabel={`${label}: ${exact(value)}`}>
      <Text style={[s.lineLabel, strong && { fontWeight: "700", color: color.text }]} numberOfLines={2}>
        {label}
      </Text>
      <Text style={[s.lineValue, strong && { fontWeight: "700", fontSize: 16 }]}>{exact(value)}</Text>
    </View>
  );
}

export function Figure({
  label,
  value,
  unit,
  size = 32,
  highlight,
}: {
  label?: string;
  value: unknown;
  unit?: string | null;
  size?: number;
  highlight?: boolean;
}) {
  return (
    <View accessible accessibilityLabel={`${label ? label + ": " : ""}${exact(value)}${unit ? " " + unit : ""}`} style={{ gap: space(1) }}>
      {label ? <Text style={s.figureLabel}>{label}</Text> : null}
      <View style={[{ alignSelf: "flex-start", maxWidth: "100%" }, highlight && s.highlight]}>
        <Text
          style={[s.figure, { fontSize: size, lineHeight: size * 1.15 }, highlight && { color: color.onSignal }]}
          adjustsFontSizeToFit
          numberOfLines={1}
        >
          {exact(value)}
          {unit ? (
            <Text style={{ fontSize: Math.max(14, size * 0.45), fontWeight: "600", color: highlight ? color.onSignal : color.textMuted }}> {unit}</Text>
          ) : null}
        </Text>
      </View>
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
      style={({ pressed }) => [
        s.chip,
        active && s.chipActive,
        pressed && !active && { backgroundColor: color.surfaceHover },
        pressed && { transform: [{ scale: 0.98 }] },
        disabled && { opacity: 0.5 },
      ]}
    >
      <Text style={[s.chipText, active && { color: color.onPrimary }]} numberOfLines={2}>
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
              <Text style={[s.segmentText, on && { color: color.primaryText }]} numberOfLines={1}>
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
      <View style={[s.box, value && s.boxOn]}>{value ? <Text style={{ color: color.onPrimary, fontWeight: "900" }}>✓</Text> : null}</View>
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
          if (!reduced) LayoutAnimation.configureNext(LayoutAnimation.create(motion.base, "easeInEaseOut", "opacity"));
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
  const [fill, ink, icon] =
    tone === "error"
      ? [color.dangerSubtle, color.danger, "✕"]
      : tone === "success"
        ? [color.successSubtle, color.success, "✓"]
        : [color.primarySubtle, color.primaryText, "i"];
  return (
    <View style={[s.notice, { backgroundColor: fill }]} accessibilityRole={tone === "error" ? "alert" : undefined} accessibilityLiveRegion="polite">
      <Text style={[s.noticeIcon, { color: ink, borderColor: ink }]}>{icon}</Text>
      <Text style={[s.p, { flex: 1, color: tone === "info" ? color.text : ink }, tone === "error" && { fontWeight: "600" }]}>{text}</Text>
    </View>
  );
}

export function Empty({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: color.signal }} />
      </View>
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
  return <Text style={[s.sectionKicker, style]}>{children}</Text>;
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
  const [first, negative] = chartColors();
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
              <View style={[s.barFill, { width: width as ViewStyle["width"], backgroundColor: v < 0 ? negative : first }]} />
            </View>
          </View>
        );
      })}
      {rows.length > 12 ? <Text style={s.meta}>Showing 12 of {rows.length}. The table has every row.</Text> : null}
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
  const ink = chartColors()[0];
  return (
    <View style={{ marginTop: space(3) }} accessible accessibilityLabel={`Line chart from ${rows[0].label} to ${rows[rows.length - 1].label}`}>
      <Svg width="100%" height={height} viewBox="0 0 100 100" preserveAspectRatio="none">
        <Path d="M0 25 L100 25 M0 50 L100 50 M0 75 L100 75" stroke={color.grid} strokeWidth={1} vectorEffect="non-scaling-stroke" />
        <Path d={`${d} L100 100 L0 100 Z`} fill={ink} opacity={0.12} />
        <Path d={d} stroke={ink} strokeWidth={2.5} fill="none" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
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
    <View style={s.tableFrame}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View>
          <View style={[s.tr, { backgroundColor: color.surfaceSunken }]}>
            {columns.map((c, j) => (
              <Text key={`${c}-${j}`} style={[s.td, s.th, rows[0] && numeric(rows[0][j]) && s.tdNum]} numberOfLines={2}>
                {c}
              </Text>
            ))}
          </View>
          {rows.slice(0, limit).map((row, i) => (
            <View key={i} style={s.tr}>
              {row.map((cell, j) => (
                <Text key={j} style={[s.td, numeric(cell) && s.tdNum]} numberOfLines={2} selectable>
                  {raw(cell)}
                </Text>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      {rows.length > limit ? <Text style={[s.meta, { margin: space(2) }]}>Showing {limit} of {rows.length} rows</Text> : null}
    </View>
  );
}

const tabular: TextStyle = { fontVariant: ["tabular-nums"] };

const makeStyles = () =>
  StyleSheet.create({
    safe: { flex: 1, backgroundColor: color.field },
    header: { paddingHorizontal: space(5), paddingTop: space(2), paddingBottom: space(6) },
    headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 44 },
    brandRow: { flexDirection: "row", alignItems: "center", gap: space(2) },
    brand: { color: color.onField, ...font.heading, letterSpacing: -0.3 },
    brandMark: { borderWidth: 2, borderColor: color.onField, alignItems: "center", justifyContent: "center" },
    backButton: { minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: space(2), marginLeft: -space(2), borderRadius: 22 },
    back: { color: color.onField, fontSize: 16, fontWeight: "600" },
    kicker: { color: color.onFieldMuted, fontSize: 14, fontWeight: "600", marginTop: space(4) },
    title: { color: color.onField, ...font.heading, fontSize: 30, lineHeight: 34, letterSpacing: -0.6, marginTop: space(1) },
    paper: { flex: 1, backgroundColor: color.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: "hidden" },
    body: { padding: space(5), paddingBottom: space(16), gap: space(4) },
    button: { minHeight: 48, borderRadius: 10, paddingHorizontal: space(5), alignItems: "center", justifyContent: "center" },
    primary: { backgroundColor: color.primary },
    secondary: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.borderStrong },
    ghost: { backgroundColor: "transparent", minHeight: 44, paddingHorizontal: space(3) },
    dangerButton: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.danger },
    buttonText: { color: color.onPrimary, fontSize: 16, fontWeight: "600", textAlign: "center" },
    label: { color: color.text, fontWeight: "600", marginBottom: space(1.5), fontSize: 14 },
    halo: { borderWidth: 3, borderColor: "transparent", borderRadius: 11, margin: -3 },
    input: {
      backgroundColor: color.surface,
      borderWidth: 1,
      borderColor: color.borderStrong,
      borderRadius: 8,
      paddingHorizontal: space(3.5),
      paddingVertical: space(2.5),
      minHeight: 46,
      fontSize: 16,
      color: color.text,
    },
    card: {
      backgroundColor: color.surface,
      borderRadius: 14,
      padding: space(4),
      borderWidth: 1,
      borderColor: color.border,
      gap: space(1),
      shadowColor: color.shadow,
      shadowOpacity: 0.06,
      shadowRadius: 3,
      shadowOffset: { width: 0, height: 1 },
      elevation: 1,
    },
    cardField: { backgroundColor: color.field, borderColor: color.fieldSoft },
    receiptWrap: {
      shadowColor: color.shadow,
      shadowOpacity: 0.12,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      elevation: 3,
      borderRadius: 14,
    },
    receipt: {
      backgroundColor: color.surface,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: color.border,
      borderLeftWidth: 3,
      borderLeftColor: color.primary,
      padding: space(4),
      paddingBottom: space(4.5),
      overflow: "hidden",
    },
    receiptKicker: { fontSize: 13, fontWeight: "600", color: color.primaryText, marginBottom: space(1) },
    receiptHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space(3) },
    receiptTitle: { flex: 1, ...font.headingSemi, fontSize: 19, color: color.text, lineHeight: 24, letterSpacing: -0.3 },
    receiptFooter: { fontSize: 13, color: color.textMuted },
    stamp: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, maxWidth: 180 },
    stampIcon: { fontSize: 12, fontWeight: "800" },
    stampText: { fontSize: 13, fontWeight: "600", flexShrink: 1 },
    dash: { height: StyleSheet.hairlineWidth, backgroundColor: color.border, marginVertical: space(3) },
    line: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "baseline",
      gap: space(3),
      paddingVertical: space(2),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: color.border,
    },
    lineLabel: { flex: 1, color: color.textSecondary, fontSize: 15 },
    lineValue: { color: color.text, fontSize: 15, fontWeight: "600", textAlign: "right", flexShrink: 1, ...tabular },
    figureLabel: { color: color.textMuted, fontSize: 14, fontWeight: "500" },
    figure: { color: color.text, fontWeight: "700", letterSpacing: -0.5, ...tabular },
    highlight: { backgroundColor: color.signal, borderRadius: 6, paddingHorizontal: space(2), paddingVertical: 2, transform: [{ rotate: "-0.6deg" }] },
    traceTrack: { height: 14, justifyContent: "center" },
    traceRail: { position: "absolute", left: 6, right: 6, height: 2, borderRadius: 1 },
    traceNodes: { flexDirection: "row", justifyContent: "space-between" },
    traceNode: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
    traceLabel: { flex: 1, fontSize: 12, fontWeight: "500" },
    chip: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: space(4),
      paddingVertical: space(2),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: color.borderStrong,
      backgroundColor: color.surface,
      maxWidth: "100%",
    },
    chipActive: { backgroundColor: color.primary, borderColor: color.primary },
    chipText: { color: color.primaryText, fontWeight: "600", fontSize: 15 },
    segment: { flexDirection: "row", backgroundColor: color.surfaceSunken, borderRadius: 12, padding: 3, gap: 3 },
    segmentItem: { flex: 1, minHeight: 42, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: space(2) },
    segmentOn: {
      backgroundColor: color.surface,
      shadowColor: color.shadow,
      shadowOpacity: 0.1,
      shadowRadius: 4,
      shadowOffset: { width: 0, height: 1 },
      elevation: 1,
    },
    segmentText: { color: color.textSecondary, fontWeight: "600", fontSize: 15 },
    toggle: { flexDirection: "row", alignItems: "center", gap: space(3), minHeight: 48 },
    box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: color.borderStrong, alignItems: "center", justifyContent: "center", backgroundColor: color.surface },
    boxOn: { backgroundColor: color.primary, borderColor: color.primary },
    listItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: space(3),
      minHeight: 60,
      paddingVertical: space(3),
      paddingHorizontal: space(1),
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: color.border,
    },
    listTitle: { color: color.text, fontSize: 16, fontWeight: "600" },
    chevron: { color: color.textMuted, fontSize: 24, fontWeight: "300" },
    meta: { fontSize: 13, color: color.textMuted, ...tabular },
    disclosure: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.border },
    disclosureHead: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    disclosureTitle: { color: color.text, fontSize: 15, fontWeight: "600" },
    notice: { flexDirection: "row", alignItems: "flex-start", gap: space(2.5), borderRadius: 10, padding: space(3) },
    noticeIcon: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, textAlign: "center", fontSize: 12, lineHeight: 17, fontWeight: "800", marginTop: 1 },
    empty: { alignItems: "center", gap: space(2), paddingVertical: space(8), paddingHorizontal: space(4) },
    emptyMark: { width: 44, height: 44, borderRadius: 22, backgroundColor: color.primary, alignItems: "center", justifyContent: "center", marginBottom: space(1) },
    emptyTitle: { ...font.heading, fontSize: 22, letterSpacing: -0.4, color: color.text, textAlign: "center" },
    sectionKicker: { fontSize: 14, fontWeight: "600", color: color.primaryText, marginTop: space(2) },
    muted: { color: color.textMuted, fontSize: 15, lineHeight: 21 },
    p: { color: color.text, fontSize: 15, lineHeight: 22 },
    h: { ...font.headingSemi, fontSize: 20, lineHeight: 25, letterSpacing: -0.3, color: color.text, marginTop: space(3) },
    error: { color: color.danger, fontWeight: "600", fontSize: 15 },
    barLabelRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6, gap: space(2) },
    barLabel: { flex: 1, color: color.textSecondary, fontSize: 14 },
    barValue: { color: color.text, fontSize: 14, fontWeight: "600", ...tabular },
    barTrack: { height: 8, backgroundColor: color.surfaceSunken, borderRadius: 4, overflow: "hidden" },
    barFill: { height: 8, borderRadius: 4 },
    tableFrame: { marginTop: space(3), borderWidth: StyleSheet.hairlineWidth, borderColor: color.border, borderRadius: 10, overflow: "hidden", backgroundColor: color.surface },
    tr: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border },
    td: { width: 124, paddingVertical: space(2.5), paddingHorizontal: space(2), fontSize: 13, color: color.text, ...tabular },
    tdNum: { textAlign: "right" },
    th: { fontWeight: "600", color: color.textSecondary },
    row: { flexDirection: "row", flexWrap: "wrap", gap: space(2) },
  });

export const s = makeStyles();

export function restyle() {
  Object.assign(s, makeStyles());
}
