/* Use case: The phone app's full chat history page.
What it does: Lists the user's private chats (searched on the server, grouped by day, 50 at a time), reopens one in the main chat, and renames or hides a chat through the live threads API. */

import { useEffect, useState } from "react";
import { Alert, Text, TextInput, View } from "react-native";
import { api, listFiles, Source } from "../api";
import { useNav } from "../nav";
import { color, space } from "../theme";
import { Button, Empty, ErrorText, Field, Kicker, ListItem, Loading, Screen, s, when, why } from "../ui";

type Chat = {
  id: string;
  title: string;
  named: boolean;
  dataset_id: string;
  upload_id: string;
  dataset_name: string;
  filename: string;
  last_activity: string;
  turn_count: number;
};

const PAGE = 50;

function path(workspaceId: string, search: string, after?: Chat) {
  const params = [`q=${encodeURIComponent(search.trim())}`, `limit=${PAGE}`];
  if (after) params.push(`after=${encodeURIComponent(`${after.last_activity}|${after.id}`)}`);
  return `/workspaces/${workspaceId}/threads?${params.join("&")}`;
}

function dayOf(value: string, now = new Date()) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = 86400000;
  const time = new Date(value).getTime();
  return time >= midnight ? "Today" : time >= midnight - day ? "Yesterday" : time >= midnight - 7 * day ? "Previous 7 days" : "Older";
}

export function ChatsScreen() {
  const nav = useNav();
  const [search, setSearch] = useState("");
  const [chats, setChats] = useState<Chat[] | null>(null);
  const [more, setMore] = useState(false);
  const [files, setFiles] = useState<Source[]>([]);
  const [editing, setEditing] = useState("");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(after?: Chat) {
    setError("");
    try {
      const page = await api<Chat[]>(path(nav.workspaceId, search, after));
      setChats((all) => (after ? [...(all ?? []), ...page] : page));
      setMore(page.length === PAGE);
    } catch (cause) {
      setError(why(cause, "Could not load your chats."));
      if (!after) setChats([]);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => load(), search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [search, nav.workspaceId]);

  useEffect(() => {
    listFiles(nav.workspaceId).then(setFiles).catch(() => undefined);
  }, [nav.workspaceId]);

  function open(chat: Chat) {
    const source = files.find((f) => f.upload.id === chat.upload_id);
    if (!source) return setError("The file for this chat is no longer available to you.");
    nav.open({ mode: "chat", threadId: chat.id, source });
  }

  async function rename(chat: Chat) {
    const next = title.trim();
    if (!next) return;
    setBusy(true);
    setError("");
    try {
      await api(`/workspaces/${nav.workspaceId}/threads/${chat.id}`, { method: "PATCH", body: { title: next.slice(0, 120) } });
      setChats((all) => (all ?? []).map((c) => (c.id === chat.id ? { ...c, title: next.slice(0, 120), named: true } : c)));
      setEditing("");
    } catch (cause) {
      setError(why(cause, "Could not rename this chat."));
    } finally {
      setBusy(false);
    }
  }

  function hide(chat: Chat) {
    Alert.alert("Hide this chat?", "It leaves your list. Saved answers and exports are kept.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Hide",
        style: "destructive",
        onPress: async () => {
          setError("");
          try {
            await api(`/workspaces/${nav.workspaceId}/threads/${chat.id}`, { method: "DELETE" });
            setChats((all) => (all ?? []).filter((c) => c.id !== chat.id));
          } catch (cause) {
            setError(why(cause, "Could not hide this chat."));
          }
        },
      },
    ]);
  }

  let last = "";
  return (
    <Screen kicker="Private to you" title="Your chats" onBack={nav.back}>
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search chats"
        placeholderTextColor={color.textMuted}
        style={s.input}
        accessibilityLabel="Search chats"
        maxLength={100}
        returnKeyType="search"
        autoCorrect={false}
      />
      <ErrorText text={error} />
      {chats === null ? (
        <Loading label="Loading your chats…" />
      ) : chats.length === 0 ? (
        <Empty
          title={search ? "No chats match." : "No chats yet."}
          text={search ? "Try another word from the chat title." : "Ask a question about a file and it appears here."}
          action={search ? undefined : "Start a chat"}
          onAction={() => nav.open({ mode: "chat" })}
        />
      ) : (
        <View>
          {chats.map((chat) => {
            const group = dayOf(chat.last_activity);
            const header = group !== last;
            last = group;
            return (
              <View key={chat.id}>
                {header ? <Kicker style={{ marginTop: space(4), marginBottom: space(1) }}>{group}</Kicker> : null}
                {editing === chat.id ? (
                  <View style={{ paddingVertical: space(3), gap: space(2), borderBottomWidth: 1, borderBottomColor: color.border }}>
                    <Field label="Chat name" value={title} onChangeText={setTitle} maxLength={120} autoFocus onSubmitEditing={() => rename(chat)} />
                    <View style={s.row}>
                      <Button label="Save name" onPress={() => rename(chat)} busy={busy} disabled={!title.trim()} style={{ flex: 1 }} />
                      <Button kind="ghost" label="Cancel" onPress={() => setEditing("")} />
                    </View>
                  </View>
                ) : (
                  <>
                    <ListItem
                      title={chat.title || "Untitled chat"}
                      hint={`${chat.dataset_name} · ${chat.filename}`}
                      meta={`${chat.turn_count} ${chat.turn_count === 1 ? "QUESTION" : "QUESTIONS"} · ${when(chat.last_activity).toUpperCase()}`}
                      onPress={() => open(chat)}
                    />
                    <View style={[s.row, { justifyContent: "flex-end", marginTop: -space(1) }]}>
                      <Button
                        kind="ghost"
                        label="Rename"
                        onPress={() => {
                          setEditing(chat.id);
                          setTitle(chat.title);
                        }}
                      />
                      <Button kind="ghost" label="Hide" onPress={() => hide(chat)} />
                    </View>
                  </>
                )}
              </View>
            );
          })}
          {more ? <Button kind="secondary" label="Show older chats" onPress={() => load(chats[chats.length - 1])} style={{ marginTop: space(4) }} /> : null}
          <Text style={[s.meta, { marginTop: space(4), textAlign: "center" }]}>ONLY YOU CAN SEE YOUR CHATS</Text>
        </View>
      )}
    </Screen>
  );
}
