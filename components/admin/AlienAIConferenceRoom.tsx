"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { LiveAvatarSession, SessionEvent } from "@heygen/liveavatar-web-sdk";
import LiveAvatarEmbed from "./LiveAvatarEmbed";
import ConferenceWebRTCBridge, { type SpeechRequest } from "@/components/admin/ConferenceWebRTCBridge";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  engine?: string;
}

interface AssistantNames {
  architect: string;
  referee: string;
  marketing: string;
}

type EngineMode =
  | "conference"
  | "nuance_lab"
  | "frontend_v0"
  | "backend_architect"
  | "referee_escrow"
  | "marketing_engine";

const MODES: { id: EngineMode; label: string }[] = [
  { id: "conference", label: "Conference" },
  { id: "nuance_lab", label: "Astra / Nuance Lab" },
  { id: "frontend_v0", label: "Vex / Front-end" },
  { id: "backend_architect", label: "Vex / Back-end" },
  { id: "referee_escrow", label: "Kael / Referee" },
  { id: "marketing_engine", label: "Lyra / Marketing" },
];

const SOCIAL_PLATFORMS = [
  { id: "youtube", name: "YouTube" },
  { id: "instagram", name: "Instagram" },
  { id: "tiktok", name: "TikTok" },
  { id: "kick", name: "Kick" },
  { id: "twitch", name: "Twitch" },
  { id: "capcut", name: "CapCut" },
];

const DEFAULT_NAMES = {
  commander: "Alien AI",
  chief: "Astra (Chief Executive & Nuance Lab Director)",
  assistants: {
    architect: "Vex (Front-End & Back-End Builder)",
    referee: "Kael (Galactic Referee & Escrow Guard)",
    marketing: "Lyra (Marketing, CapCut & Social Director)",
  } satisfies AssistantNames,
};

const NAMES_KEY = "dg_alien_names_v2";
const MAX_HISTORY = 12;
const AVATAR_IDLE_STATUS = "Avatar offline. Start it for live lip-sync.";

const WELCOME: ChatMessage = {
  role: "assistant",
  content:
    "Boardroom ready. Alien AI, Astra and the specialists Vex, Kael and Lyra are standing by. Pick an engine below or name an assistant in your message.",
};

function readStoredNames() {
  try {
    const raw = localStorage.getItem(NAMES_KEY);
    if (!raw) return DEFAULT_NAMES;
    const parsed = JSON.parse(raw) as Partial<typeof DEFAULT_NAMES>;
    const text = (v: unknown, fallback: string) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 80) : fallback);
    return {
      commander: text(parsed.commander, DEFAULT_NAMES.commander),
      chief: text(parsed.chief, DEFAULT_NAMES.chief),
      assistants: {
        architect: text(parsed.assistants?.architect, DEFAULT_NAMES.assistants.architect),
        referee: text(parsed.assistants?.referee, DEFAULT_NAMES.assistants.referee),
        marketing: text(parsed.assistants?.marketing, DEFAULT_NAMES.assistants.marketing),
      },
    };
  } catch {
    return DEFAULT_NAMES;
  }
}

async function postJson<T>(url: string, payload: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });
  const data = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !data) throw new Error(data?.error || `Request failed (${res.status}).`);
  return data;
}

export default function AlienAIConferenceRoom() {
  const [commanderName, setCommanderName] = useState(DEFAULT_NAMES.commander);
  const [chiefName, setChiefName] = useState(DEFAULT_NAMES.chief);
  const [assistants, setAssistants] = useState<AssistantNames>(DEFAULT_NAMES.assistants);
  const [editingNames, setEditingNames] = useState(false);

  const [mode, setMode] = useState<EngineMode>("conference");
  const [allowSettlement, setAllowSettlement] = useState(false);
  const [allowPublish, setAllowPublish] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([WELCOME]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [speech, setSpeech] = useState<SpeechRequest | null>(null);
  const speechIdRef = useRef(0);
  const frameSourceRef = useRef<(() => string | null) | null>(null);
  const transcriptEndRef = useRef<HTMLDivElement | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const avatarClientRef = useRef<LiveAvatarSession | null>(null);
  const avatarVideoRef = useRef<HTMLVideoElement | null>(null);
  const [avatarLive, setAvatarLive] = useState(false);
  const [avatarConnecting, setAvatarConnecting] = useState(false);
  const [avatarStatus, setAvatarStatus] = useState(AVATAR_IDLE_STATUS);

  const [broadcastText, setBroadcastText] = useState("");
  const [connectedSocials, setConnectedSocials] = useState<Record<string, boolean>>(
    Object.fromEntries(SOCIAL_PLATFORMS.map((s) => [s.id, true])),
  );
  const [broadcastStatus, setBroadcastStatus] = useState<string | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);

  useEffect(() => {
    // Stored names are only readable in the browser, so apply them after hydration.
    const frame = requestAnimationFrame(() => {
      const stored = readStoredNames();
      setCommanderName(stored.commander);
      setChiefName(stored.chief);
      setAssistants(stored.assistants);
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ block: "end" });
  }, [messages, loading]);

  useEffect(() => {
    return () => {
      requestRef.current?.abort();
      avatarClientRef.current?.stop().catch(() => {});
    };
  }, []);

  const handleFrameSource = useCallback((capture: (() => string | null) | null) => {
    frameSourceRef.current = capture;
  }, []);

  const saveNames = () => {
    try {
      localStorage.setItem(NAMES_KEY, JSON.stringify({ commander: commanderName, chief: chiefName, assistants }));
    } catch {
      // Names still apply for this session if storage is blocked.
    }
    setEditingNames(false);
  };

  const toggleAvatar = async () => {
    if (avatarLive || avatarConnecting) {
      const session = avatarClientRef.current;
      avatarClientRef.current = null;
      await session?.stop().catch(() => {});
      setAvatarLive(false);
      setAvatarConnecting(false);
      setAvatarStatus(AVATAR_IDLE_STATUS);
      return;
    }

    setAvatarConnecting(true);
    setAvatarStatus("Connecting avatar...");
    let session: LiveAvatarSession | null = null;
    try {
      const { token } = await postJson<{ token: string }>("/api/admin/avatar-token", {});
      // Text-driven: the microphone never opens, so the avatar only says the replies Alien AI generates.
      const created = new LiveAvatarSession(token, { voiceChat: { autoStart: false, defaultMuted: true } });
      session = created;
      avatarClientRef.current = created;

      created.on(SessionEvent.SESSION_STREAM_READY, () => {
        if (avatarClientRef.current !== created) return;
        if (avatarVideoRef.current) created.attach(avatarVideoRef.current);
        setAvatarLive(true);
        setAvatarConnecting(false);
        setAvatarStatus("Live. Replies are spoken by the avatar.");
      });
      created.on(SessionEvent.SESSION_DISCONNECTED, () => {
        if (avatarClientRef.current !== created) return;
        avatarClientRef.current = null;
        setAvatarLive(false);
        setAvatarConnecting(false);
        setAvatarStatus("Avatar disconnected.");
      });

      await created.start();
    } catch (err) {
      if (session && avatarClientRef.current === session) avatarClientRef.current = null;
      await session?.stop().catch(() => {});
      setAvatarLive(false);
      setAvatarConnecting(false);
      setAvatarStatus(err instanceof Error ? err.message : "Could not start the avatar.");
    }
  };

  const speak = async (text: string) => {
    const client = avatarClientRef.current;
    if (avatarLive && client) {
      const spoken = text
        .replace(/```[\s\S]*?```/g, "I put the code in the transcript.")
        .replace(/https?:\/\/\S+/g, "link")
        .replace(/[*#_`>|~-]+/g, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 600);
      if (spoken) {
        try {
          client.interrupt();
          client.repeat(spoken);
        } catch {
          // A dropped avatar connection should not break the chat; the transcript still shows the reply.
        }
      }
      return;
    }
    speechIdRef.current += 1;
    setSpeech({ id: speechIdRef.current, text });
  };

  const sendBroadcast = async () => {
    const platforms = SOCIAL_PLATFORMS.filter((s) => connectedSocials[s.id]).map((s) => s.id);
    const caption = broadcastText.trim();
    if (!caption || platforms.length === 0 || broadcasting) return;

    setBroadcasting(true);
    setBroadcastStatus(null);
    try {
      const data = await postJson<{ results: Record<string, string> }>("/api/admin/social-broadcast", {
        platforms,
        caption,
        commanderName,
      });
      setBroadcastStatus(
        Object.entries(data.results)
          .map(([platform, result]) => `${platform.toUpperCase()}: ${result}`)
          .join(" | "),
      );
      if (Object.values(data.results).every((r) => r === "Sent")) setBroadcastText("");
    } catch (err) {
      setBroadcastStatus(err instanceof Error ? err.message : "Broadcast failed.");
    } finally {
      setBroadcasting(false);
    }
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;

    const history: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(history);
    setInput("");
    setLoading(true);
    window.speechSynthesis?.cancel();

    const controller = new AbortController();
    requestRef.current = controller;

    try {
      const names = { commanderName, chiefName, assistants };
      const mention = (re: RegExp) => re.test(text);
      const target: EngineMode =
        mode !== "conference"
          ? mode
          : mention(/\b(astra|nuance lab)\b/i)
            ? "nuance_lab"
            : mention(/\bvex\b/i)
              ? "frontend_v0"
              : mention(/\bkael\b/i)
                ? "referee_escrow"
                : mention(/\blyra\b/i)
                  ? "marketing_engine"
                  : "conference";

      let reply: string;
      let engine: string;

      if (target === "nuance_lab") {
        const data = await postJson<{ reply: string }>("/api/admin/astra-chief", { task: text, ...names }, controller.signal);
        reply = data.reply;
        engine = `${chiefName} | Nuance Lab`;
      } else if (target === "frontend_v0" || target === "backend_architect") {
        const data = await postJson<{ reply: string }>(
          "/api/admin/vex-builder",
          { task: text, mode: target, assistantName: assistants.architect },
          controller.signal,
        );
        reply = data.reply;
        engine = `${assistants.architect} | Pull requests only`;
      } else if (target === "referee_escrow") {
        const data = await postJson<{ reply: string }>(
          "/api/admin/kael-referee",
          { task: text, assistantName: assistants.referee, allowSettlement },
          controller.signal,
        );
        reply = data.reply;
        engine = `${assistants.referee} | ${allowSettlement ? "Settlement enabled" : "Audit only"}`;
      } else if (target === "marketing_engine") {
        const data = await postJson<{ reply: string }>(
          "/api/admin/lyra-marketing",
          { task: text, assistantName: assistants.marketing, allowPublish },
          controller.signal,
        );
        reply = data.reply;
        engine = `${assistants.marketing} | ${allowPublish ? "Publishing enabled" : "Draft only"}`;
      } else {
        const turns = history
          .slice(-MAX_HISTORY)
          .filter((m, i, arr) => !(i === 0 && m.role === "assistant" && arr.length > 1))
          .map(({ role, content }) => ({ role, content }));
        const data = await postJson<{ reply: string; engine: string }>(
          "/api/admin/alien-ai",
          { messages: turns, mode: "conference", commanderName, assistants, imageFrameBase64: frameSourceRef.current?.() ?? null },
          controller.signal,
        );
        reply = data.reply;
        engine = data.engine;
      }

      setMessages([...history, { role: "assistant", content: reply, engine }]);
      void speak(reply);
    } catch (err) {
      if (controller.signal.aborted) return;
      setMessages([
        ...history,
        { role: "assistant", content: `Request failed: ${err instanceof Error ? err.message : "unknown error"}`, engine: "System" },
      ]);
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col gap-4 text-white">
      <ConferenceWebRTCBridge
        commanderName={commanderName}
        chiefName={chiefName}
        speech={avatarLive ? null : speech}
        onFrameSource={handleFrameSource}
      />

      <section aria-label="Alien AI avatar" className="rounded-2xl border border-purple-400/30 bg-[#0b0f24] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-purple-200">{commanderName}</h2>
            <p role="status" className="text-xs text-slate-400">
              {avatarStatus}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={toggleAvatar}
              className="rounded-lg border border-purple-400/40 bg-purple-500/20 px-3 py-1.5 text-xs font-extrabold uppercase text-purple-100 hover:bg-purple-500/30"
            >
              {avatarLive || avatarConnecting ? "Stop avatar" : "Start avatar"}
            </button>
            <button
              type="button"
              onClick={() => setEditingNames((v) => !v)}
              className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-extrabold uppercase text-slate-200 hover:bg-white/10"
            >
              Rename
            </button>
          </div>
        </div>

        <video
          ref={avatarVideoRef}
          autoPlay
          playsInline
          aria-label="Alien AI live avatar"
          className={`mt-3 w-full max-w-md rounded-xl bg-black ${avatarLive ? "" : "hidden"}`}
        />

        {editingNames && (
          <form
            className="mt-3 grid gap-2 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              saveNames();
            }}
          >
            {[
              { label: "Commander", value: commanderName, set: setCommanderName },
              { label: "Chief assistant", value: chiefName, set: setChiefName },
              { label: "Builder", value: assistants.architect, set: (v: string) => setAssistants((a) => ({ ...a, architect: v })) },
              { label: "Referee", value: assistants.referee, set: (v: string) => setAssistants((a) => ({ ...a, referee: v })) },
              { label: "Marketing", value: assistants.marketing, set: (v: string) => setAssistants((a) => ({ ...a, marketing: v })) },
            ].map((field) => (
              <label key={field.label} className="flex flex-col gap-1 text-[11px] font-bold uppercase text-slate-400">
                {field.label}
                <input
                  value={field.value}
                  maxLength={80}
                  onChange={(e) => field.set(e.target.value)}
                  className="rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm font-normal normal-case text-white"
                />
              </label>
            ))}
            <button type="submit" className="rounded-lg bg-emerald-500 px-3 py-2 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400 sm:col-span-2">
              Save names
            </button>
          </form>
        )}
      </section>

      <LiveAvatarEmbed name={commanderName} />

      <section aria-label="Executive chat" className="rounded-2xl border border-cyan-400/30 bg-[#070c1c] p-4">
        <div role="group" aria-label="Engine" className="flex flex-wrap gap-2">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-extrabold uppercase transition ${
                mode === m.id ? "border-cyan-300 bg-cyan-500/25 text-cyan-100" : "border-white/10 bg-white/5 text-slate-400 hover:text-slate-200"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-300">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allowSettlement} onChange={(e) => setAllowSettlement(e.target.checked)} />
            Let Kael settle matches (moves CloutBucks, cannot be undone)
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allowPublish} onChange={(e) => setAllowPublish(e.target.checked)} />
            Let Lyra post to social channels
          </label>
        </div>

        <div role="log" aria-live="polite" className="mt-3 flex max-h-96 flex-col gap-3 overflow-y-auto rounded-xl bg-black/30 p-3">
          {messages.map((m, i) => (
            <div key={i} className={`max-w-[92%] rounded-xl px-3 py-2 text-sm ${m.role === "user" ? "self-end bg-cyan-600/30" : "self-start bg-white/5"}`}>
              {m.engine && <p className="mb-1 text-[10px] font-bold uppercase tracking-wider text-purple-300">{m.engine}</p>}
              <p className="whitespace-pre-wrap break-words leading-relaxed">{m.content}</p>
            </div>
          ))}
          {loading && <p className="self-start text-xs text-slate-400">Working on it...</p>}
          <div ref={transcriptEndRef} />
        </div>

        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
        >
          <label htmlFor="alien-ai-input" className="sr-only">
            Directive for Alien AI
          </label>
          <textarea
            id="alien-ai-input"
            value={input}
            rows={2}
            maxLength={4000}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault();
                void sendMessage();
              }
            }}
            placeholder="Issue a directive. Enter to send, Shift+Enter for a new line."
            className="flex-1 resize-none rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="rounded-xl bg-cyan-500 px-4 text-xs font-black uppercase text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      </section>

      <section aria-label="Social broadcast" className="rounded-2xl border border-amber-400/30 bg-[#0d0b1a] p-4">
        <h2 className="text-sm font-black uppercase tracking-wider text-amber-200">Broadcast to channels</h2>
        <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-300">
          {SOCIAL_PLATFORMS.map((s) => (
            <label key={s.id} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={connectedSocials[s.id]}
                onChange={(e) => setConnectedSocials((prev) => ({ ...prev, [s.id]: e.target.checked }))}
              />
              {s.name}
            </label>
          ))}
        </div>
        <label htmlFor="broadcast-copy" className="sr-only">
          Broadcast copy
        </label>
        <textarea
          id="broadcast-copy"
          value={broadcastText}
          rows={3}
          maxLength={2000}
          onChange={(e) => setBroadcastText(e.target.value)}
          placeholder="Write the post. Only CloutBucks and bragging rights, never cash prizes."
          className="mt-2 w-full resize-none rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500"
        />
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={sendBroadcast}
            disabled={broadcasting || !broadcastText.trim()}
            className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {broadcasting ? "Sending..." : "Broadcast"}
          </button>
          {broadcastStatus && (
            <p role="status" className="text-xs text-slate-300">
              {broadcastStatus}
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
