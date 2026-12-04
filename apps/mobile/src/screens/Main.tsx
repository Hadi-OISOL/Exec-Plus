/* Use case: The phone app's single main screen, laid out like a chat app.
What it does: Shows a navy top bar (menu, current file, new chat), the chat or the file's analytics, a Chat/Analytics switch at the bottom and a side drawer with the Osalytix mark, site-style line icons and every chat, analysis and workspace option. */

import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { api, listFiles, rootOf, Source } from "../api";
import { Focus, useNav } from "../nav";
import { Icon, IconName } from "../icons";
import { color, font, motion, space } from "../theme";
import { Appear, Backdrop, Brand, Button, Card, easeOut, Gradient, GradientText, Loading, P, s, Trace, useReducedMotion } from "../ui";
import { ChatView } from "./Chat";
import { FILE_TABS, FileAnalytics, useFileGate } from "./File";
import { FileQuestions } from "./FileQuestions";

type Thread = { id: string; title: string; dataset_name: string; upload_id: string; last_activity: string };

export function MainScreen({ focus, setFocus }: { focus: Focus; setFocus: (next: Focus) => void }) {
  const nav = useNav();
  const insets = useSafeAreaInsets();
  const [files, setFiles] = useState<Source[] | null>(null);
  const [threads, setThreads] = useState<Thread[]>([]);
  const [me, setMe] = useState<{ display_name: string; email: string } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [picker, setPicker] = useState(false);
  const [staff, setStaff] = useState<string | null>(null);
  const source = focus.source;
  const gate = useFileGate(source, focus.fresh);

  const loadThreads = useCallback(() => {
    api<Thread[]>(`/workspaces/${nav.workspaceId}/threads`).then(setThreads).catch(() => undefined);
  }, [nav.workspaceId]);

  useEffect(() => {
    listFiles(nav.workspaceId)
      .then((list) => {
        setFiles(list);
        if (!focus.source && list[0]) setFocus({ ...focus, source: list[0] });
      })
      .catch(() => setFiles([]));
    api<{ display_name: string; email: string }>("/auth/me").then(setMe).catch(() => undefined);
    api<{ role: string | null }>("/admin/access").then((r) => setStaff(r.role)).catch(() => setStaff(null));
    loadThreads();
  }, [nav.workspaceId]);

  const open = (next: Partial<Focus>) => {
    setDrawer(false);
    setPicker(false);
    setFocus({ ...focus, threadId: undefined, question: undefined, fresh: false, ...next, chatKey: focus.chatKey + 1 });
  };
  const go = (route: Parameters<typeof nav.push>[0]) => {
    setDrawer(false);
    setPicker(false);
    nav.push(route);
  };
  const ask = (question: string) => open({ mode: "chat", question });

  if (gate.phase === "questions" && gate.brief && source)
    return <FileQuestions brief={gate.brief} root={rootOf(source)} title={source.datasetName} onDone={gate.finish} />;

  let content;
  if (files === null || (files.length && !source)) content = <Loading label="Opening your workspace…" />;
  else if (!files.length || !source)
    content = (
      <ScrollView contentContainerStyle={{ padding: space(6), gap: space(4), paddingTop: space(10) }}>
        <Appear>
          <Text style={s.sectionKicker}>Step 1 of 3</Text>
          <View accessible accessibilityRole="header" accessibilityLabel="Every answer starts with one file." style={{ marginTop: space(2) }}>
            <Text style={{ ...font.heading, fontSize: 36, lineHeight: 39, letterSpacing: -1.1, color: color.text }}>Every answer starts with</Text>
            <GradientText lines={["one file."]} size={36} label="one file." />
          </View>
        </Appear>
        <P muted>Upload a spreadsheet or try a fictional sample. Osalytix reads it, asks a few short questions, then answers in plain words with the exact figures.</P>
        <Card style={{ gap: space(3), paddingVertical: space(4) }}>
          {["Upload a file", "Answer a few questions", "Ask anything"].map((step, i) => (
            <View key={step} style={{ flexDirection: "row", alignItems: "center", gap: space(3) }}>
              <View style={{ width: 30, height: 30, borderRadius: 15, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: color.surfaceSunken, borderWidth: i === 0 ? 0 : 1, borderColor: color.borderStrong }}>
                {i === 0 ? <Gradient /> : null}
                <Text style={{ color: i === 0 ? color.onPrimary : color.textSecondary, ...font.headingSemi }}>{i + 1}</Text>
              </View>
              <Text style={{ color: i === 0 ? color.text : color.textSecondary, fontSize: 16, ...(i === 0 ? font.semi : font.medium) }}>{step}</Text>
            </View>
          ))}
        </Card>
        <Trace steps={["Your file", "Read-only query", "Matching rows"]} style={{ marginVertical: space(2) }} />
        <Button label="Add a file" onPress={() => go({ name: "files" })} />
        <Button kind="ghost" label="Connect a database or Google Sheet" onPress={() => go({ name: "sources" })} />
      </ScrollView>
    );
  else if (gate.phase === "checking") content = <Loading label="Reading your file…" />;
  else if (focus.mode === "chat")
    content = (
      <ChatView
        key={focus.chatKey}
        workspaceId={nav.workspaceId}
        source={source}
        threadId={focus.threadId}
        question={focus.question}
        onThread={(id) => {
          setFocus({ ...focus, threadId: id, question: undefined });
          loadThreads();
        }}
      />
    );
  else
    content = (
      <ScrollView contentContainerStyle={{ padding: space(4), paddingBottom: space(10) }}>
        <FileAnalytics source={source} tab={focus.tab} onTab={(tab) => setFocus({ ...focus, tab })} ask={ask} onReview={gate.reviewAgain} />
      </ScrollView>
    );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: color.field }} edges={["top"]}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: space(3), paddingVertical: space(2.5), gap: space(2) }}>
        <IconButton label="Open menu" icon="menu" onPress={() => { loadThreads(); setDrawer(true); }} />
        <Pressable
          onPress={() => setPicker(true)}
          accessibilityRole="button"
          accessibilityLabel="Choose a file"
          style={({ pressed }) => ({
            flex: 1,
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: space(1.5),
            borderRadius: 14,
            borderWidth: 1,
            borderColor: color.border,
            paddingHorizontal: space(3),
            backgroundColor: pressed ? color.fieldSoft : color.glow,
          })}
        >
          <View style={{ alignItems: "center", flexShrink: 1 }}>
            <Text style={{ ...font.label, color: color.onFieldMuted, fontSize: 9.5 }}>{source ? "Asking about" : "Osalytix"}</Text>
            <Text style={{ color: color.onField, ...font.headingSemi, fontSize: 16, letterSpacing: -0.2 }} numberOfLines={1}>
              {source?.datasetName ?? "No file yet"}
            </Text>
          </View>
          <Icon name="chev" size={16} color={color.onFieldMuted} />
        </Pressable>
        <IconButton label="New chat" icon="edit" onPress={() => open({ mode: "chat" })} />
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: color.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: StyleSheet.hairlineWidth, borderBottomWidth: 0, borderColor: color.borderStrong, overflow: "hidden" }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {content}
      </KeyboardAvoidingView>

      <View style={{ flexDirection: "row", backgroundColor: color.surface, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.border, paddingBottom: insets.bottom }}>
        {(
          [
            ["chat", "Chat", "chat"],
            ["analytics", "Analytics", "chart"],
          ] as const
        ).map(([mode, label, icon]) => {
          const active = focus.mode === mode;
          return (
            <Pressable
              key={mode}
              onPress={() => setFocus({ ...focus, mode })}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={{ flex: 1, alignItems: "center", paddingVertical: space(2.5) }}
            >
              <View style={{ paddingHorizontal: space(5), paddingVertical: 4, borderRadius: 999, backgroundColor: active ? color.primarySubtle : "transparent" }}>
                <Icon name={icon} size={22} color={active ? color.primaryText : color.textMuted} />
              </View>
              <Text style={{ fontSize: 12.5, ...(active ? font.semi : font.medium), color: active ? color.primaryText : color.textMuted, marginTop: 2 }}>{label}</Text>
            </Pressable>
          );
        })}
      </View>

      <Drawer open={drawer} onClose={() => setDrawer(false)}>
        <View style={{ paddingHorizontal: space(5), paddingTop: insets.top + space(4), paddingBottom: space(3), borderBottomWidth: 1, borderBottomColor: color.border }}>
          <Backdrop />
          <Brand size={20} byline ring={color.rail} />
          {me ? (
            <Text style={{ ...font.body, color: color.onRailMuted, marginTop: space(3) }} numberOfLines={1}>
              {me.display_name} · {me.email}
            </Text>
          ) : null}
          <Button label="+  New chat" onPress={() => open({ mode: "chat" })} style={{ marginTop: space(4) }} />
        </View>
        <ScrollView contentContainerStyle={{ paddingHorizontal: space(3), paddingBottom: insets.bottom + space(8) }}>
          <Section title="Recent chats" />
          {threads.length === 0 ? <DrawerText>No chats yet. Ask your first question.</DrawerText> : null}
          {threads.slice(0, 8).map((t) => (
            <DrawerItem
              key={t.id}
              label={t.title || "Untitled chat"}
              icon="chat"
              hint={t.dataset_name}
              active={focus.mode === "chat" && focus.threadId === t.id}
              onPress={() => open({ mode: "chat", threadId: t.id, source: files?.find((f) => f.upload.id === t.upload_id) ?? source })}
            />
          ))}
          <DrawerItem label="All chats" icon="chat" onPress={() => go({ name: "chats" })} />
          <Section title="Analyze this file" />
          {FILE_TABS.map(([tab, label]) => (
            <DrawerItem key={tab} label={label} icon={TAB_ICONS[tab]} active={focus.mode === "analytics" && focus.tab === tab} onPress={() => open({ mode: "analytics", tab })} />
          ))}
          {source ? (
            <>
              {(
                [
                  ["forecasts", "Forecasts", "trend"],
                  ["anomalies", "Unusual values & anomalies", "alert"],
                  ["drivers", "Explain a change", "search"],
                  ["scenarios", "What-if scenarios", "flask"],
                  ["recommendations", "Budget recommendations", "target"],
                  ["decisions", "More decision tools", "sliders"],
                  ["builder", "Dashboard builder", "layers"],
                ] as const
              ).map(([name, label, icon]) => (
                <DrawerItem key={name} label={label} icon={icon} onPress={() => go({ name, source })} />
              ))}
              <Section title="Library" />
              <DrawerItem label="Studies & dashboards" icon="layers" onPress={() => go({ name: "studies", source })} />
              <DrawerItem label="Saved work" icon="book" onPress={() => go({ name: "saved", source })} />
              <DrawerItem label="Refresh & alerts" icon="refresh" onPress={() => go({ name: "refresh", source })} />
            </>
          ) : null}
          <Section title="Data" />
          <DrawerItem label="Switch file" icon="swap" onPress={() => { setDrawer(false); setPicker(true); }} />
          <DrawerItem label="Upload or manage files" icon="file" onPress={() => go({ name: "files" })} />
          <DrawerItem label="Search data" icon="search" onPress={() => go({ name: "search" })} />
          {source ? (
            <>
              <DrawerItem label="Prepare data" icon="wrench" onPress={() => go({ name: "prepare", source })} />
              <DrawerItem label="Data meaning" icon="evidence" onPress={() => go({ name: "meaning", source })} />
              <DrawerItem label="Documents" icon="book" onPress={() => go({ name: "documents", source })} />
            </>
          ) : null}
          <DrawerItem label="Connect sources" icon="plug" onPress={() => go({ name: "sources", source })} />
          <Section title="Workspace" />
          <DrawerItem label="Team" icon="users" onPress={() => go({ name: "team" })} />
          <DrawerItem label="Workspaces & access" icon="shield" onPress={() => go({ name: "workspaces" })} />
          <DrawerItem label="Organization & departments" icon="globe" onPress={() => go({ name: "organizations" })} />
          <DrawerItem label="Connect your own tools" icon="puzzle" onPress={() => go({ name: "integrations" })} />
          <DrawerItem label="Usage & retention" icon="chart" onPress={() => go({ name: "usage" })} />
          <Section title="You" />
          <DrawerItem label="My memory" icon="memory" onPress={() => go({ name: "memory" })} />
          <DrawerItem label="Activity history" icon="clock" onPress={() => go({ name: "audit" })} />
          <DrawerItem label="Sign-in & security" icon="shield" onPress={() => go({ name: "security" })} />
          <DrawerItem label="Plan, usage and account" icon="user" onPress={() => go({ name: "account" })} />
          <DrawerItem label="Help and support" icon="lifebuoy" onPress={() => go({ name: "support" })} />
          {staff ? <DrawerItem label="Admin console" icon="wrench" hint={`Staff · ${staff}`} onPress={() => go({ name: "admin" })} /> : null}
          <DrawerItem label="Sign out" icon="logout" onPress={nav.signOut} />
        </ScrollView>
      </Drawer>

      <Modal visible={picker} transparent animationType="slide" onRequestClose={() => setPicker(false)}>
        <Pressable style={{ flex: 1, backgroundColor: color.scrim }} onPress={() => setPicker(false)} accessibilityLabel="Close" />
        <View style={{ backgroundColor: color.bg, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: space(5), paddingBottom: insets.bottom + space(5), maxHeight: "70%" }}>
          <Text style={{ ...s.sectionKicker, marginTop: 0 }}>Datasets</Text>
          <Text style={{ ...font.heading, fontSize: 22, color: color.text, marginBottom: space(3) }} accessibilityRole="header">Choose a file</Text>
          <ScrollView>
            {(files ?? []).map((f) => (
              <Pressable
                key={f.upload.id}
                onPress={() => open({ source: f })}
                accessibilityRole="button"
                accessibilityState={{ selected: f.upload.id === source?.upload.id }}
                style={({ pressed }) => [
                  s.card,
                  { marginBottom: space(2), paddingVertical: space(3) },
                  f.upload.id === source?.upload.id && { borderColor: color.sky, backgroundColor: color.primarySubtle, shadowColor: color.sky, shadowOpacity: 0.45, shadowRadius: 10, shadowOffset: { width: 0, height: 0 } },
                  pressed && { backgroundColor: color.surfaceHover },
                ]}
              >
                <Text style={{ fontSize: 16, ...font.semi, color: color.text }} numberOfLines={1}>
                  {f.upload.id === source?.upload.id ? "✓ " : ""}
                  {f.datasetName}
                </Text>
                <Text style={s.muted} numberOfLines={1}>
                  {f.upload.filename} · {f.upload.row_count ?? "?"} rows
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <Button kind="secondary" label="Upload a new file" onPress={() => go({ name: "files" })} style={{ marginTop: space(4) }} />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const TAB_ICONS: Record<string, IconName> = {
  insights: "spark",
  dashboard: "layers",
  findings: "target",
  closer: "eye",
  checks: "quality",
  unusual: "alert",
  forecast: "trend",
  quality: "check",
  about: "evidence",
};

function IconButton({ label, icon, onPress }: { label: string; icon: IconName; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: pressed ? color.fieldSoft : "transparent" })}
    >
      <Icon name={icon} size={22} color={color.onField} />
    </Pressable>
  );
}

function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const size = Math.min(340, width * 0.84);
  const x = useRef(new Animated.Value(-size)).current;
  const [shown, setShown] = useState(open);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (open) setShown(true);
    Animated.timing(x, { toValue: open ? 0 : -size, duration: reduced ? 0 : open ? motion.base : 120, easing: easeOut, useNativeDriver: true }).start(() => {
      if (!open) setShown(false);
    });
  }, [open, size]);

  if (!shown) return null;
  return (
    <View style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }}>
      <Pressable style={{ flex: 1, backgroundColor: color.scrim }} onPress={onClose} accessibilityLabel="Close menu" />
      <Animated.View style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: size, backgroundColor: color.rail, borderRightWidth: 1, borderRightColor: color.border, transform: [{ translateX: x }] }}>
        {children}
      </Animated.View>
    </View>
  );
}

function Section({ title }: { title: string }) {
  return (
    <Text style={{ ...font.label, color: color.onRailMuted, fontSize: 10.5, marginTop: space(5), marginBottom: space(1.5), marginLeft: space(3) }} accessibilityRole="header">
      {title}
    </Text>
  );
}

function DrawerText({ children }: { children: ReactNode }) {
  return <Text style={{ ...font.body, color: color.onRailMuted, marginLeft: space(3) }}>{children}</Text>;
}

function DrawerItem({ label, hint, active, icon, onPress }: { label: string; hint?: string; active?: boolean; icon?: IconName; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: !!active }}
      style={({ pressed }) => ({
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: space(3),
        paddingVertical: space(2),
        paddingHorizontal: space(3),
        borderRadius: 12,
        borderWidth: 1,
        borderColor: active ? color.sky : "transparent",
        backgroundColor: active ? color.primarySubtle : pressed ? color.glow : "transparent",
      })}
    >
      <Icon name={icon ?? "arrow"} size={20} color={active ? color.primaryText : color.onRailMuted} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: color.onRail, fontSize: 15, ...(active ? font.semi : font.medium) }} numberOfLines={1}>
          {label}
        </Text>
        {hint ? (
          <Text style={{ ...font.body, color: color.onRailMuted, fontSize: 13 }} numberOfLines={1}>
            {hint}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
}
