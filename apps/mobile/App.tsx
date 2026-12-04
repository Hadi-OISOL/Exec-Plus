/* Use case: Entry point of the Osalytix phone app.
What it does: Restores the secure session and the saved system/light/dark choice (dark, the site's navy look, when none is saved), loads the brand fonts, holds the app on the email-confirmation screen when the server requires it, asks new users the profile questions once, shows the single chat-style main screen and the pages opened from its menu, with Android back support. */

import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import * as SecureStore from "expo-secure-store";
import { ReactElement, useCallback, useEffect, useState } from "react";
import { BackHandler, Text, useColorScheme, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { api, ApiError, loadToken, onEmailUnverified, saveToken } from "./src/api";
import type { Source } from "./src/api";
import { Focus, NavContext, Route, SchemeContext } from "./src/nav";
import { AccountScreen } from "./src/screens/Account";
import { AdminScreen } from "./src/screens/Admin";
import { AnomaliesScreen } from "./src/screens/Anomalies";
import { BuilderScreen } from "./src/screens/Builder";
import { ChatsScreen } from "./src/screens/Chats";
import { DecisionsScreen } from "./src/screens/Decisions";
import { DocumentsScreen } from "./src/screens/Documents";
import { DriversScreen } from "./src/screens/Drivers";
import { ForecastsScreen } from "./src/screens/Forecasts";
import { IntegrationsScreen } from "./src/screens/Integrations";
import { MeaningScreen } from "./src/screens/Meaning";
import { OrganizationsScreen } from "./src/screens/Organizations";
import { PrepareScreen } from "./src/screens/Prepare";
import { RefreshScreen } from "./src/screens/Refresh";
import { SavedScreen } from "./src/screens/Saved";
import { SearchScreen } from "./src/screens/Search";
import { SecurityScreen } from "./src/screens/Security";
import { SourcesScreen } from "./src/screens/Sources";
import { StudiesScreen } from "./src/screens/Studies";
import { UsageScreen } from "./src/screens/Usage";
import { WorkspacesScreen } from "./src/screens/Workspaces";
import { AuthScreen } from "./src/screens/Auth";
import { RecommendationsScreen, ScenariosScreen, SupportScreen, TeamScreen } from "./src/screens/Features";
import { FilesScreen } from "./src/screens/Files";
import { MainScreen } from "./src/screens/Main";
import { ProfileScreen } from "./src/screens/Profile";
import { VerifyScreen } from "./src/screens/Verify";
import { AuditScreen, MemoryScreen } from "./src/screens/Workspace";
import { applyBrandFonts, applyScheme, BRAND_FONTS, color, Scheme, scheme, SchemeChoice } from "./src/theme";
import { Empty, Loading, restyle, Screen } from "./src/ui";

type Session = { workspaceId: string; profilePending: boolean };
const START: Focus = { mode: "chat", tab: "insights", chatKey: 0 };

const SCHEME_KEY = "osalytix.scheme";

export default function App() {
  const system = useColorScheme();
  const [choice, setChoice] = useState<SchemeChoice>("dark");
  useEffect(() => {
    SecureStore.getItemAsync(SCHEME_KEY)
      .then((saved) => (saved === "light" || saved === "dark" || saved === "system" ? setChoice(saved) : undefined))
      .catch(() => undefined);
  }, []);
  const [fontsLoaded, fontError] = useFonts(BRAND_FONTS);
  const [fontApplied, setFontApplied] = useState(false);
  const effective: Scheme = choice === "system" ? (system === "dark" ? "dark" : "light") : choice;
  if (scheme !== effective) {
    applyScheme(effective);
    restyle();
  }
  if (fontsLoaded && !fontApplied) {
    applyBrandFonts();
    restyle();
    setFontApplied(true);
  }
  const control = {
    choice,
    setChoice: (next: SchemeChoice) => {
      setChoice(next);
      SecureStore.setItemAsync(SCHEME_KEY, next).catch(() => undefined);
    },
  };
  return (
    <SafeAreaProvider>
      <StatusBar style={effective === "dark" ? "light" : "dark"} />
      <SchemeContext.Provider value={control}>
        {fontsLoaded || fontError ? <Root themeKey={effective} /> : <View style={{ flex: 1, backgroundColor: color.field }} />}
      </SchemeContext.Provider>
    </SafeAreaProvider>
  );
}

function Root({ themeKey }: { themeKey: Scheme }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [stack, setStack] = useState<Route[]>([{ name: "main" }]);
  const [focus, setFocus] = useState<Focus>(START);
  const [bootError, setBootError] = useState("");
  const [unverified, setUnverified] = useState(false);

  useEffect(() => {
    onEmailUnverified(() => setUnverified(true));
    return () => onEmailUnverified(null);
  }, []);

  const start = useCallback(async () => {
    setBootError("");
    try {
      if (!(await loadToken())) return setSession(null);
      const workspaces = await api<{ id: string }[]>("/workspaces");
      const profile = await api<{ status: string }>("/me/profile").catch(() => ({ status: "completed" }));
      if (!workspaces.length) throw new Error("This account has no workspace yet. Create one on the website.");
      setUnverified(false);
      setSession({ workspaceId: workspaces[0].id, profilePending: profile.status === "pending" });
      setStack([{ name: "main" }]);
      setFocus(START);
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === "email_not_verified") return;
      if (cause instanceof ApiError && cause.status === 401) {
        await saveToken(null);
        return setSession(null);
      }
      setBootError(cause instanceof Error ? cause.message : "Could not reach Osalytix.");
      setSession(null);
    }
  }, []);

  useEffect(() => {
    start();
  }, [start]);

  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);

  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (stack.length > 1) {
        back();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, back]);

  const signOut = async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    await saveToken(null);
    setUnverified(false);
    setSession(null);
  };

  if (unverified) return <VerifyScreen key={themeKey} onCheck={start} onSignOut={signOut} />;

  if (session === undefined)
    return (
      <View style={{ flex: 1, backgroundColor: color.bg, justifyContent: "center" }}>
        <Loading label="Opening Osalytix…" />
      </View>
    );

  if (session === null)
    return (
      <View key={themeKey} style={{ flex: 1 }}>
        {bootError ? (
          <Text accessibilityRole="alert" style={{ backgroundColor: color.surface, color: color.danger, fontWeight: "600", padding: 12, paddingTop: 48 }}>{bootError}</Text>
        ) : null}
        <AuthScreen onSignedIn={start} />
      </View>
    );

  if (session.profilePending)
    return <ProfileScreen key={themeKey} onDone={() => setSession({ ...session, profilePending: false })} />;

  const nav = {
    push: (next: Route) => setStack((s) => [...s, next]),
    back,
    open: (next: Partial<Focus>) => {
      setFocus((current) => ({ ...current, threadId: undefined, question: undefined, ...next, chatKey: current.chatKey + 1 }));
      setStack([{ name: "main" }]);
    },
    workspaceId: session.workspaceId,
    switchWorkspace: (id: string) => {
      setSession({ ...session, workspaceId: id });
      setStack([{ name: "main" }]);
      setFocus({ ...START, chatKey: focus.chatKey + 1 });
    },
    signOut,
  };
  const route = stack[stack.length - 1];

  return (
    <NavContext.Provider value={nav}>
      <View key={themeKey} style={{ flex: 1, backgroundColor: color.field }}>
        {route.name === "main" ? <MainScreen focus={focus} setFocus={setFocus} /> : renderRoute(route, session.workspaceId, back)}
      </View>
    </NavContext.Provider>
  );
}

function renderRoute(route: Route, workspaceId: string, back: () => void) {
  const plain: Record<string, () => ReactElement> = {
    files: () => <FilesScreen />,
    memory: () => <MemoryScreen />,
    audit: () => <AuditScreen />,
    account: () => <AccountScreen />,
    profile: () => <ProfileScreen onDone={back} />,
    team: () => <TeamScreen workspaceId={workspaceId} />,
    support: () => <SupportScreen workspaceId={workspaceId} />,
    chats: () => <ChatsScreen />,
    search: () => <SearchScreen />,
    sources: () => <SourcesScreen source={route.source} />,
    security: () => <SecurityScreen />,
    workspaces: () => <WorkspacesScreen />,
    usage: () => <UsageScreen />,
    integrations: () => <IntegrationsScreen />,
    organizations: () => <OrganizationsScreen />,
    admin: () => <AdminScreen />,
  };
  const withSource: Record<string, (source: Source) => ReactElement> = {
    scenarios: (source) => <ScenariosScreen source={source} />,
    recommendations: (source) => <RecommendationsScreen source={source} />,
    prepare: (source) => <PrepareScreen source={source} />,
    meaning: (source) => <MeaningScreen source={source} />,
    documents: (source) => <DocumentsScreen source={source} />,
    saved: (source) => <SavedScreen source={source} />,
    studies: (source) => <StudiesScreen source={source} />,
    builder: (source) => <BuilderScreen source={source} />,
    forecasts: (source) => <ForecastsScreen source={source} />,
    anomalies: (source) => <AnomaliesScreen source={source} />,
    drivers: (source) => <DriversScreen source={source} />,
    decisions: (source) => <DecisionsScreen source={source} />,
    refresh: (source) => <RefreshScreen source={source} />,
  };
  if (plain[route.name]) return plain[route.name]();
  if (route.source && withSource[route.name]) return withSource[route.name](route.source);
  return <MainFallback onBack={back} />;
}

function MainFallback({ onBack }: { onBack: () => void }) {
  return (
    <Screen kicker="Osalytix" title="Open a file first" onBack={onBack}>
      <Empty title="This page needs a file." text="Choose a file from the top of the main screen, then try again." action="Go back" onAction={onBack} />
    </Screen>
  );
}

