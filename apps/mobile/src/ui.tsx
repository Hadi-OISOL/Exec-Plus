/* Use case: Shared building blocks for the Osalytix phone app screens.
What it does: Provides the oisol.ai Osalytix kit (navy screen frame with the Osalytix mark, gradient buttons and chips, inputs, cards, agent-window answer cards with the "Double-checked" tag, mono labels, the dataset → query → rows trace, segmented choices, list rows, notices, empty states, exact tables, gradient bar and area charts, the ✦ spark and gradient headline text) plus small loading and motion helpers. */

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
import Svg, { Circle, Defs, LinearGradient, Path, Pattern, RadialGradient, Rect, Stop, Text as SvgText, TSpan } from "react-native-svg";
import { Icon, Mark } from "./icons";
import { chartColors, color, font, gradient, gradientText, motion, scheme, space } from "./theme";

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

export const easeOut = Easing.bezier(0.2, 0.7, 0.2, 1);

export function Appear({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: ViewStyle }) {
  const reduced = useReducedMotion();
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return value.setValue(1);
    Animated.timing(value, { toValue: 1, duration: motion.base, delay, easing: easeOut, useNativeDriver: true }).start();
  }, [reduced]);
  return (
    <Animated.View
      style={[style, { opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}
    >
      {children}
    </Animated.View>
  );
}

export function Gradient({ colors = gradient.action, radius = 0, vertical }: { colors?: readonly string[]; radius?: number; vertical?: boolean }) {
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none">
      <Defs>
        <LinearGradient id="fill" x1="0" y1="0" x2={vertical ? "0" : "1"} y2={vertical ? "1" : "0.18"}>
          {colors.map((stop, i) => (
            <Stop key={stop + i} offset={colors.length === 1 ? 0 : i / (colors.length - 1)} stopColor={stop} />
          ))}
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" rx={radius} ry={radius} fill="url(#fill)" />
    </Svg>
  );
}

export function Backdrop() {
  const dot = scheme === "dark" ? "#ffffff" : "#0b1a3d";
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <Pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse">
          <Circle cx="2" cy="2" r="1" fill={dot} fillOpacity={0.09} />
        </Pattern>
        <RadialGradient id="glow" cx="85%" cy="8%" r="75%">
          <Stop offset="0" stopColor={gradient.brand[1]} stopOpacity={scheme === "dark" ? 0.3 : 0.16} />
          <Stop offset="0.55" stopColor={gradient.brand[0]} stopOpacity={scheme === "dark" ? 0.08 : 0.04} />
          <Stop offset="1" stopColor={gradient.brand[0]} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width="100%" height="100%" fill="url(#dots)" />
      <Rect width="100%" height="100%" fill="url(#glow)" />
    </Svg>
  );
}

export function Pill({ children }: { children: string }) {
  return (
    <View style={s.pill}>
      <View style={s.pillDot} />
      <Text style={s.pillText}>{children}</Text>
    </View>
  );
}

export function GradientText({ lines, size = 40, label }: { lines: string[]; size?: number; label: string }) {
  const lineHeight = size * 1.08;
  const longest = Math.max(...lines.map((l) => l.length));
  const width = Math.ceil(longest * size * 0.6);
  const family = font.heading.fontFamily;
  return (
    <View accessible accessibilityRole="header" accessibilityLabel={label}>
      <Svg width="100%" height={lineHeight * lines.length + size * 0.18} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Defs>
          <LinearGradient id="ink" x1="0" y1="0" x2={width} y2="0" gradientUnits="userSpaceOnUse">
            {gradientText().map((stop, i, all) => (
              <Stop key={stop} offset={i / (all.length - 1)} stopColor={stop} />
            ))}
          </LinearGradient>
        </Defs>
        <SvgText fill="url(#ink)" fontSize={size} fontFamily={family} fontWeight={family ? undefined : "800"} letterSpacing={-size * 0.03}>
          {lines.map((line, i) => (
            <TSpan key={line + i} x="0" y={size + i * lineHeight}>
              {line}
            </TSpan>
          ))}
        </SvgText>
      </Svg>
    </View>
  );
}

export function Spark({ size = 30, busy }: { size?: number; busy?: boolean }) {
  const reduced = useReducedMotion();
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!busy || reduced) return pulse.setValue(1);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 0.55, duration: 350, easing: easeOut, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1, duration: 350, easing: easeOut, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [busy, reduced]);
  return (
    <Animated.View
      style={[s.spark, { width: size, height: size, borderRadius: size * 0.3, opacity: pulse }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Gradient colors={gradient.brand} radius={size * 0.3} />
      <Text style={{ color: "#ffffff", fontSize: size * 0.48, lineHeight: size * 0.62 }}>✦</Text>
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
              style={({ pressed }) => [s.backButton, pressed && { backgroundColor: color.glow }]}
            >
              <View style={{ transform: [{ rotate: "90deg" }] }}>
                <Icon name="chev" size={20} color={color.onField} />
              </View>
              <Text style={s.back}>Back</Text>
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

export function Brand({ size = 17, byline, ring }: { size?: number; onDark?: boolean; byline?: boolean; ring?: string }) {
  return (
    <View style={s.brandRow} accessible accessibilityLabel={byline ? "Osalytix by OISOL" : "Osalytix"}>
      <Mark size={size * 1.75} ink={scheme === "dark" ? "#ffffff" : "#0b2150"} ring={ring ?? color.field} />
      <Text style={[s.brand, { fontSize: size * 1.15 }]}>Osalytix</Text>
      {byline ? <Text style={s.byline}>by OISOL</Text> : null}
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
        kind === "secondary" && s.secondary,
        kind === "ghost" && s.ghost,
        kind === "danger" && s.dangerButton,
        pressed && !off && kind !== "primary" && { backgroundColor: color.surfaceHover },
        pressed && !off && { transform: [{ scale: 0.97 }] },
        off && { opacity: 0.5 },
        style,
      ]}
    >
      {({ pressed }) => (
        <>
          {kind === "primary" ? <Gradient radius={12} colors={pressed && !off ? [gradient.action[0], gradient.action[0]] : gradient.action} /> : null}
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
        </>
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
          style={[s.input, focused && { borderColor: color.sky }, props.multiline && { minHeight: 88, textAlignVertical: "top" }, props.style]}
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
  const ink = onField ? color.onFieldMuted : color.textMuted;
  const stops = gradient.brand;
  return (
    <View style={[{ gap: space(1.5) }, style]} accessible accessibilityLabel={`Traced: ${steps.join(", then ")}`}>
      <View style={s.traceTrack}>
        <View style={[s.traceRail, { backgroundColor: onField ? color.fieldSoft : color.border }]} />
        <Animated.View style={[s.traceRail, { right: undefined, overflow: "hidden", width: grow.interpolate({ inputRange: [0, 1], outputRange: ["0%", "96%"] }) }]}>
          <Gradient colors={stops} />
        </Animated.View>
        <View style={s.traceNodes}>
          {steps.map((step, i) => (
            <View
              key={step}
              style={[
                s.traceNode,
                { borderColor: stops[Math.min(i, stops.length - 1)], backgroundColor: onField ? color.field : color.surface },
                i === steps.length - 1 && { backgroundColor: color.teal, borderColor: color.teal },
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
        {kicker ? <Text style={s.receiptKicker} numberOfLines={1}>{kicker}</Text> : null}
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
      <Text style={[s.lineLabel, strong && { ...font.semi, color: color.text }]} numberOfLines={2}>
        {label}
      </Text>
      <Text style={[s.lineValue, strong && { fontSize: 17 }]}>{exact(value)}</Text>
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
      {label ? <Text style={s.figureLabel} numberOfLines={2}>{label}</Text> : null}
      <Text
        style={[s.figure, { fontSize: size, lineHeight: size * 1.18 }, highlight && { color: color.signal }]}
        adjustsFontSizeToFit
        numberOfLines={1}
      >
        {exact(value)}
        {unit ? <Text style={[s.figureUnit, { fontSize: Math.max(13, size * 0.42) }]}> {unit}</Text> : null}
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
      style={({ pressed }) => [
        s.chip,
        active && s.chipActive,
        pressed && !active && { backgroundColor: color.surfaceHover },
        pressed && { transform: [{ scale: 0.97 }] },
        disabled && { opacity: 0.5 },
      ]}
    >
      {active ? <Gradient /> : null}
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
              <Text style={[s.segmentText, on && { color: color.text }]} numberOfLines={1}>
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
      <View style={[s.box, value && s.boxOn]}>{value ? <Icon name="check" size={16} color={color.onPrimary} strokeWidth={2.6} /> : null}</View>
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
      {right ?? (onPress ? <View style={{ transform: [{ rotate: "-90deg" }] }}><Icon name="chev" size={18} color={color.textMuted} /></View> : null)}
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
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}>
          <Icon name="chev" size={18} color={color.primaryText} />
        </View>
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
      <Text style={[s.p, { flex: 1, color: tone === "info" ? color.text : ink }, tone === "error" && font.semi]}>{text}</Text>
    </View>
  );
}

export function Empty({ title, text, action, onAction }: { title: string; text?: string; action?: string; onAction?: () => void }) {
  return (
    <View style={s.empty}>
      <View style={s.emptyMark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Mark size={30} ink={scheme === "dark" ? "#ffffff" : "#0b2150"} ring={color.surfaceSunken} />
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
      <ActivityIndicator color={color.sky} size="large" />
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

export function Bullets({ items }: { items: string[] }) {
  return (
    <View style={{ gap: space(2) }}>
      {items.map((item, i) => (
        <View key={`${i}-${item}`} style={{ flexDirection: "row", gap: space(2.5), alignItems: "flex-start" }}>
          <View style={s.bulletDot} />
          <Text style={[s.p, { flex: 1 }]}>{item}</Text>
        </View>
      ))}
    </View>
  );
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
  const { negative } = chartColors();
  return (
    <View style={{ gap: space(3), marginTop: space(2) }} accessibilityLabel="Bar chart">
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
              <View style={[s.barFill, { width: width as ViewStyle["width"] }, v < 0 && { backgroundColor: negative }]}>
                {v < 0 ? null : <Gradient colors={gradient.brand} />}
              </View>
            </View>
          </View>
        );
      })}
      {rows.length > 12 ? <Text style={s.meta}>Showing 12 of {rows.length}. The table has every row.</Text> : null}
    </View>
  );
}

export function Trend({ rows, height = 132 }: { rows: { label: string; value: unknown }[]; height?: number }) {
  const points = rows.map((r) => Number(r.value));
  if (points.length < 2 || points.some((v) => !Number.isFinite(v))) return null;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const top = 18;
  const y = (v: number) => top + (1 - (v - min) / span) * (88 - top);
  const x = (i: number) => (i / (points.length - 1)) * 100;
  const d = points.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join(" ");
  const peak = points.indexOf(max);
  const { series } = chartColors();
  const px = x(peak);
  return (
    <View
      style={{ marginTop: space(3) }}
      accessible
      accessibilityLabel={`Line chart from ${rows[0].label} to ${rows[rows.length - 1].label}, peak ${exact(rows[peak].value)} at ${rows[peak].label}`}
    >
      <View style={{ height }}>
        <Svg width="100%" height={height} viewBox="0 0 100 100" preserveAspectRatio="none">
          <Defs>
            <LinearGradient id="area" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={color.sky} stopOpacity={0.34} />
              <Stop offset="1" stopColor={color.sky} stopOpacity={0} />
            </LinearGradient>
            <LinearGradient id="stroke" x1="0" y1="0" x2="1" y2="0">
              <Stop offset="0" stopColor={series} />
              <Stop offset="1" stopColor={color.sky} />
            </LinearGradient>
          </Defs>
          <Path d="M0 30 L100 30 M0 59 L100 59 M0 88 L100 88" stroke={color.grid} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <Path d={`${d} L100 100 L0 100 Z`} fill="url(#area)" />
          <Path d={d} stroke="url(#stroke)" strokeWidth={2.5} fill="none" vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
        <View style={[s.peakDot, { left: `${px}%`, top: (y(max) / 100) * height - 5 }]} />
        <Text
          style={[s.peakLabel, px > 70 ? { right: `${100 - px}%` } : { left: `${Math.max(0, px - 6)}%` }, { top: Math.max(0, (y(max) / 100) * height - 26) }]}
          numberOfLines={1}
        >
          Peak {exact(rows[peak].value)}
        </Text>
      </View>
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
    brand: { color: color.onField, ...font.heading, letterSpacing: -0.6 },
    byline: {
      ...font.label,
      fontSize: 10,
      color: color.onFieldMuted,
      borderLeftWidth: 1,
      borderLeftColor: color.borderStrong,
      paddingLeft: space(2),
      marginLeft: space(0.5),
    },
    backButton: { minHeight: 44, minWidth: 44, flexDirection: "row", alignItems: "center", gap: 2, paddingHorizontal: space(2), marginLeft: -space(2), borderRadius: 12 },
    back: { color: color.onField, fontSize: 16, ...font.semi },
    kicker: { ...font.label, color: color.onFieldMuted, fontSize: 11, marginTop: space(5) },
    title: { color: color.onField, ...font.heading, fontSize: 30, lineHeight: 36, letterSpacing: -0.9, marginTop: space(1.5) },
    paper: {
      flex: 1,
      backgroundColor: color.bg,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderWidth: StyleSheet.hairlineWidth,
      borderBottomWidth: 0,
      borderColor: color.borderStrong,
      overflow: "hidden",
    },
    body: { padding: space(5), paddingBottom: space(16), gap: space(4) },
    button: { minHeight: 50, borderRadius: 12, paddingHorizontal: space(5), alignItems: "center", justifyContent: "center" },
    primary: {
      backgroundColor: color.primary,
      shadowColor: color.sky,
      shadowOpacity: scheme === "dark" ? 0.45 : 0.25,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
    },
    secondary: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.borderStrong },
    ghost: { backgroundColor: "transparent", minHeight: 44, paddingHorizontal: space(3) },
    dangerButton: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.danger },
    buttonText: { color: color.onPrimary, fontSize: 16, ...font.semi, textAlign: "center" },
    label: { color: color.text, ...font.semi, marginBottom: space(1.5), fontSize: 14 },
    halo: { borderWidth: 3, borderColor: "transparent", borderRadius: 15, margin: -3 },
    input: {
      backgroundColor: color.surfaceSunken,
      borderWidth: 1,
      borderColor: color.borderStrong,
      borderRadius: 12,
      paddingHorizontal: space(3.5),
      paddingVertical: space(2.5),
      minHeight: 48,
      fontSize: 16,
      color: color.text,
      ...font.body,
    },
    card: {
      backgroundColor: color.surface,
      borderRadius: 16,
      padding: space(4),
      borderWidth: 1,
      borderColor: color.border,
      gap: space(1),
    },
    cardField: { backgroundColor: color.field, borderColor: color.borderStrong },
    receiptWrap: {
      shadowColor: color.shadow,
      shadowOpacity: scheme === "dark" ? 0.5 : 0.08,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 14 },
      elevation: 2,
      borderRadius: 18,
    },
    receipt: {
      backgroundColor: color.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: color.borderStrong,
      padding: space(4),
      paddingBottom: space(4.5),
      overflow: "hidden",
    },
    receiptKicker: { ...font.label, fontSize: 10.5, color: color.textMuted, marginBottom: space(1.5) },
    receiptHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: space(3) },
    receiptTitle: { flex: 1, ...font.headingSemi, fontSize: 19, color: color.text, lineHeight: 25, letterSpacing: -0.4 },
    receiptFooter: { fontSize: 13, color: color.textMuted, ...font.body },
    stamp: { flexDirection: "row", alignItems: "center", gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, maxWidth: 180 },
    stampIcon: { fontSize: 12, fontWeight: "800" },
    stampText: { fontSize: 12.5, ...font.semi, flexShrink: 1 },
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
    lineLabel: { flex: 1, color: color.textSecondary, fontSize: 15, ...font.body },
    lineValue: { color: color.text, fontSize: 15, ...font.headingSemi, textAlign: "right", flexShrink: 1, ...tabular },
    figureLabel: { ...font.label, color: color.textMuted, fontSize: 10.5 },
    figure: { color: color.text, ...font.heading, letterSpacing: -0.8, ...tabular },
    figureUnit: { ...font.display, color: color.textMuted },
    traceTrack: { height: 14, justifyContent: "center" },
    traceRail: { position: "absolute", left: 6, right: 6, height: 2, borderRadius: 1 },
    traceNodes: { flexDirection: "row", justifyContent: "space-between" },
    traceNode: { width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
    traceLabel: { flex: 1, fontSize: 12, ...font.medium },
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
      overflow: "hidden",
    },
    chipActive: { borderColor: "transparent", backgroundColor: color.primary },
    chipText: { color: color.text, ...font.medium, fontSize: 14.5 },
    segment: { flexDirection: "row", backgroundColor: color.surfaceSunken, borderRadius: 14, padding: 4, gap: 4, borderWidth: 1, borderColor: color.border },
    segmentItem: { flex: 1, minHeight: 42, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: space(2) },
    segmentOn: { backgroundColor: color.surfaceRaised, borderWidth: 1, borderColor: color.borderStrong },
    segmentText: { color: color.textMuted, ...font.semi, fontSize: 15 },
    toggle: { flexDirection: "row", alignItems: "center", gap: space(3), minHeight: 48 },
    box: { width: 24, height: 24, borderRadius: 7, borderWidth: 1.5, borderColor: color.borderStrong, alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceSunken },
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
    listTitle: { color: color.text, fontSize: 16, ...font.semi },
    meta: { fontSize: 13, color: color.textMuted, ...font.body, ...tabular },
    disclosure: { borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: color.border },
    disclosureHead: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    disclosureTitle: { color: color.text, fontSize: 15, ...font.semi },
    notice: { flexDirection: "row", alignItems: "flex-start", gap: space(2.5), borderRadius: 12, padding: space(3) },
    noticeIcon: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, textAlign: "center", fontSize: 12, lineHeight: 17, fontWeight: "800", marginTop: 1 },
    empty: { alignItems: "center", gap: space(2), paddingVertical: space(8), paddingHorizontal: space(4) },
    emptyMark: {
      width: 60,
      height: 60,
      borderRadius: 18,
      backgroundColor: color.surfaceSunken,
      borderWidth: 1,
      borderColor: color.borderStrong,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: space(1),
    },
    emptyTitle: { ...font.heading, fontSize: 22, letterSpacing: -0.5, color: color.text, textAlign: "center" },
    sectionKicker: { ...font.label, fontSize: 11, color: color.textMuted, marginTop: space(2) },
    muted: { color: color.textMuted, fontSize: 15, lineHeight: 22, ...font.body },
    p: { color: color.text, fontSize: 15, lineHeight: 23, ...font.body },
    h: { ...font.headingSemi, fontSize: 20, lineHeight: 26, letterSpacing: -0.4, color: color.text, marginTop: space(3) },
    error: { color: color.danger, ...font.semi, fontSize: 15 },
    pill: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: space(2),
      paddingHorizontal: space(3.5),
      paddingVertical: space(1.5),
      borderRadius: 999,
      borderWidth: 1,
      borderColor: color.teal,
      backgroundColor: color.glow,
    },
    pillDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.teal, shadowColor: color.teal, shadowOpacity: 0.9, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
    pillText: { ...font.label, fontSize: 11, color: color.teal },
    bulletDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: color.teal, marginTop: 8 },
    spark: {
      alignItems: "center",
      justifyContent: "center",
      shadowColor: color.sky,
      shadowOpacity: 0.7,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 0 },
    },
    peakDot: { position: "absolute", width: 10, height: 10, marginLeft: -5, borderRadius: 5, backgroundColor: color.sky, borderWidth: 2, borderColor: color.surface },
    peakLabel: { position: "absolute", ...font.semi, fontSize: 12, color: color.text, ...tabular },
    barLabelRow: { flexDirection: "row", justifyContent: "space-between", marginBottom: 6, gap: space(2) },
    barLabel: { flex: 1, color: color.textSecondary, fontSize: 14, ...font.body },
    barValue: { color: color.text, fontSize: 14, ...font.headingSemi, ...tabular },
    barTrack: { height: 10, backgroundColor: color.surfaceSunken, borderRadius: 5, overflow: "hidden" },
    barFill: { height: 10, borderRadius: 5, overflow: "hidden" },
    tableFrame: { marginTop: space(3), borderWidth: 1, borderColor: color.border, borderRadius: 12, overflow: "hidden", backgroundColor: color.surface },
    tr: { flexDirection: "row", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.border },
    td: { width: 124, paddingVertical: space(2.5), paddingHorizontal: space(2), fontSize: 13, color: color.text, ...font.body, ...tabular },
    tdNum: { textAlign: "right" },
    th: { ...font.label, fontSize: 10, letterSpacing: 1, color: color.textMuted },
    row: { flexDirection: "row", flexWrap: "wrap", gap: space(2) },
  });

export const s = makeStyles();

const refreshers: (() => void)[] = [];

export function themed<T extends object>(make: () => T): T {
  const styles = make();
  refreshers.push(() => Object.assign(styles, make()));
  return styles;
}

export function restyle() {
  Object.assign(s, makeStyles());
  refreshers.forEach((refresh) => refresh());
}
