"use client";

import React, { useEffect, useRef, useState } from "react";
import StreamingAvatar, {
  AvatarQuality,
  StreamingEvents,
  TaskType,
} from "@heygen/streaming-avatar";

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
  | "frontend_v0"
  | "backend_architect"
  | "nuance_lab"
  | "marketing_engine";

const SOCIAL_PLATFORMS = [
  { id: "youtube", name: "YouTube", handle: "DreamGalaxyEst TV", color: "border-rose-500/40 text-rose-300" },
  { id: "instagram", name: "Instagram", handle: "@dreamgalaxyest", color: "border-pink-500/40 text-pink-300" },
  { id: "tiktok", name: "TikTok", handle: "@dreamgalaxyest", color: "border-cyan-500/40 text-cyan-300" },
  { id: "kick", name: "Kick", handle: "https://kick.com", color: "border-emerald-500/40 text-emerald-300" },
  { id: "twitch", name: "Twitch", handle: "twitch.tv/dreamgalaxyest", color: "border-purple-500/40 text-purple-300" },
  { id: "capcut", name: "CapCut", handle: "DG Studio Templates", color: "border-amber-400/40 text-amber-300" },
];

export default function AlienAIConferenceRoom() {
  const [commanderName, setCommanderName] = useState("Alien AI");
  const [assistants, setAssistants] = useState<AssistantNames>({
    architect: "Vex (Front-End, Back-End & Nuance Lab)",
    referee: "Kael (Galactic Referee & Escrow Guard)",
    marketing: "Lyra (Marketing, CapCut & Social Director)",
  });
  const [editingNames, setEditingNames] = useState(false);

  const [connectedSocials, setConnectedSocials] = useState<Record<string, boolean>>({
    youtube: true,
    instagram: true,
    tiktok: true,
    kick: true,
    twitch: true,
    capcut: true,
  });

  const avatarClientRef = useRef<StreamingAvatar | null>(null);
  const avatarVideoRef = useRef<HTMLVideoElement | null>(null);
  const [avatarLive, setAvatarLive] = useState(false);
  const [avatarConnecting, setAvatarConnecting] = useState(false);
  const [avatarStatus, setAvatarStatus] = useState("Avatar Offline — Tap to Connect Live Video");

  const [cameraOn, setCameraOn] = useState(false);
  const founderVideoRef = useRef<HTMLVideoElement | null>(null);
  const founderStreamRef = useRef<MediaStream | null>(null);

  const [mode, setMode] = useState<EngineMode>("conference");
  const [broadcastText, setBroadcastText] = useState("");
  const [broadcastStatus, setBroadcastStatus] = useState<string | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Cosmic Boardroom active. Tap 'Start Live Avatar Video' to bring my photorealistic WebRTC stream online, turn on your camera so I can see you, or command any of our 5 supreme engines below.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const savedCommander = localStorage.getItem("dg_alien_commander_name");
      const savedAssistants = localStorage.getItem("dg_alien_assistants");
      if (savedCommander) setCommanderName(savedCommander);
      if (savedAssistants) setAssistants(JSON.parse(savedAssistants));
    } catch {}
  }, []);

  const saveCustomNames = () => {
    localStorage.setItem("dg_alien_commander_name", commanderName);
    localStorage.setItem("dg_alien_assistants", JSON.stringify(assistants));
    setEditingNames(false);
  };

  const toggleLiveAvatar = async () => {
    if (avatarLive) {
      await avatarClientRef.current?.stopAvatar().catch(() => {});
      avatarClientRef.current = null;
      setAvatarLive(false);
      setAvatarStatus("Avatar Offline — Tap to Connect Live Video");
      return;
    }

    setAvatarConnecting(true);
    setAvatarStatus("Establishing Quantum WebRTC Video Link...");

    try {
      const tokenRes = await fetch("/api/admin/avatar-token", { method: "POST" });
      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.token) {
        throw new Error(tokenData.error || "Could not get HeyGen token");
      }

      const avatar = new StreamingAvatar({ token: tokenData.token });
      avatarClientRef.current = avatar;

      avatar.on(StreamingEvents.STREAM_READY, (event: any) => {
        if (avatarVideoRef.current && event.detail) {
          avatarVideoRef.current.srcObject = event.detail;
          avatarVideoRef.current.play().catch(() => {});
        }
        setAvatarLive(true);
        setAvatarConnecting(false);
        setAvatarStatus("LIVE • Lip-Sync & Voice Active");
      });

      avatar.on(StreamingEvents.STREAM_DISCONNECTED, () => {
        setAvatarLive(false);
        setAvatarConnecting(false);
        setAvatarStatus("Stream Disconnected");
      });

      await avatar.createStartAvatar({
        quality: AvatarQuality.High,
        avatarName: tokenData.avatarId,
      });
    } catch (err: any) {
      setAvatarConnecting(false);
      setAvatarStatus(`Avatar Alert: ${err.message}`);
    }
  };

  const speakThroughAvatar = async (text: string) => {
    if (!avatarLive || !avatarClientRef.current) return;
    const cleanSpeech = text
      .replace(/```[\s\S]*?```/g, "I have generated the code block in the conference transcript for your review.")
      .replace(/[*#_`>-]/g, "")
      .slice(0, 600);

    try {
      await avatarClientRef.current.speak({
        text: cleanSpeech,
        taskType: TaskType.REPEAT,
      });
    } catch {}
  };

  const toggleFounderCamera = async () => {
    if (cameraOn) {
      founderStreamRef.current?.getTracks().forEach((t) => t.stop());
      founderStreamRef.current = null;
      setCameraOn(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      founderStreamRef.current = stream;
      setCameraOn(true);
      setTimeout(() => {
        if (founderVideoRef.current) founderVideoRef.current.srcObject = stream;
      }, 50);
    } catch {
      alert("Allow camera permission in your browser so Alien AI can see you during meetings.");
    }
  };

  useEffect(() => {
    return () => {
      avatarClientRef.current?.stopAvatar().catch(() => {});
      founderStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const captureFounderFrame = (): string | null => {
    if (!cameraOn || !founderVideoRef.current) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(founderVideoRef.current, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.7);
    } catch {
      return null;
    }
  };

  const triggerSocialBroadcast = async () => {
    const activeIds = Object.entries(connectedSocials)
      .filter(([, isOn]) => isOn)
      .map(([id]) => id);

    if (!broadcastText.trim() || activeIds.length === 0) return;

    setBroadcasting(true);
    setBroadcastStatus(null);
    try {
      const res = await fetch("/api/admin/social-broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          platforms: activeIds,
          caption: broadcastText.trim(),
          commanderName,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Broadcast failed");

      const summary = Object.entries(data.results || {})
        .map(([k, v]) => `${k.toUpperCase()}: ${v}`)
        .join(" • ");
      setBroadcastStatus(summary);
      setBroadcastText("");
    } catch (err: any) {
      setBroadcastStatus(`Alert: ${err.message}`);
    } finally {
      setBroadcasting(false);
    }
  };

  const sendMessage = async (presetPrompt?: string) => {
    const text = (presetPrompt ?? input).trim();
    if (!text || loading) return;

    const activeSocialList = SOCIAL_PLATFORMS.filter((s) => connectedSocials[s.id])
      .map((s) => s.name)
      .join(", ");

    const contextualUserText = `${text}\n[Active Company Channels: ${activeSocialList}]`;
    const updated: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(updated);
    setInput("");
    setLoading(true);

    try {
      const frame = captureFounderFrame();
      const res = await fetch("/api/admin/alien-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          commanderName,
          assistants,
          imageFrameBase64: frame,
          messages: updated.map((m, idx) =>
            idx === updated.length - 1
              ? { role: m.role, content: contextualUserText }
              : { role: m.role, content: m.content }
          ),
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Alien AI failed to respond");

      setMessages([
        ...updated,
        { role: "assistant", content: data.reply, engine: data.engine },
      ]);

      await speakThroughAvatar(data.reply);
    } catch (err: any) {
      setMessages([
        ...updated,
        { role: "assistant", content: `Quantum Alert: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const MODE_TABS: { id: EngineMode; label: string }[] = [
    { id: "conference", label: "Weekly Conference Room" },
    { id: "frontend_v0", label: "Front-End Studio (v0+)" },
    { id: "backend_architect", label: "Back-End Architect (Claude/Cursor+)" },
    { id: "nuance_lab", label: "Nuance Lab Engine" },
    { id: "marketing_engine", label: "Marketing, CapCut & Social" },
  ];

  return (
    <div className="space-y-6 rounded-3xl border border-cyan-500/35 bg-[#050814] p-6 text-white shadow-2xl">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Alien AI Hologram Core + Two-Way Founder Webcam */}
        <div className="relative flex flex-col items-center justify-between overflow-hidden rounded-2xl border border-cyan-400/30 bg-gradient-to-b from-[#0a1229] via-[#070b1a] to-[#050811] p-5 lg:col-span-5">
          <div className="relative my-3 flex h-44 w-44 items-center justify-center">
            <div className="absolute inset-0 animate-spin rounded-full border-2 border-dashed border-amber-400/40" style={{ animationDuration: "18s" }} />
            <div className="absolute inset-3 animate-spin rounded-full border border-cyan-400/50" style={{ animationDuration: "11s", animationDirection: "reverse" }} />
            <div className="absolute inset-6 rounded-full bg-gradient-to-tr from-cyan-500/25 via-purple-500/25 to-amber-400/20 blur-md" />

            <svg viewBox="0 0 160 160" className="relative z-10 h-36 w-36 drop-shadow-[0_0_16px_rgba(34,211,238,0.65)]">
              <defs>
                <linearGradient id="dreadGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#22d3ee" />
                  <stop offset="50%" stopColor="#a855f7" />
                  <stop offset="100%" stopColor="#fbbf24" />
                </linearGradient>
              </defs>
              <path d="M48 64 C28 84, 24 114, 34 140" stroke="url(#dreadGrad)" strokeWidth="4" fill="none" strokeLinecap="round" />
              <path d="M54 56 C36 78, 34 112, 46 144" stroke="url(#dreadGrad)" strokeWidth="4" fill="none" strokeLinecap="round" />
              <path d="M112 64 C132 84, 136 114, 126 140" stroke="url(#dreadGrad)" strokeWidth="4" fill="none" strokeLinecap="round" />
              <path d="M106 56 C124 78, 126 112, 114 144" stroke="url(#dreadGrad)" strokeWidth="4" fill="none" strokeLinecap="round" />
              <path d="M62 48 C48 68, 46 105, 56 138" stroke="#22d3ee" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
              <path d="M98 48 C112 68, 114 105, 104 138" stroke="#22d3ee" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
              <ellipse cx="80" cy="74" rx="24" ry="30" fill="#0b132b" stroke="#22d3ee" strokeWidth="2.5" />
              <polygon points="80,53 84,59 80,65 76,59" fill="#fbbf24" />
              <ellipse cx="70" cy="73" rx="6" ry="3.2" fill="#22d3ee" />
              <ellipse cx="90" cy="73" rx="6" ry="3.2" fill="#22d3ee" />
            </svg>
          </div>

          <div className="w-full text-center">
            {editingNames ? (
              <div className="space-y-2 text-left">
                <input
                  value={commanderName}
                  onChange={(e) => setCommanderName(e.target.value)}
                  aria-label="Commander name"
                  className="w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-sm text-white"
                />
                {(Object.keys(assistants) as (keyof AssistantNames)[]).map((key) => (
                  <input
                    key={key}
                    value={assistants[key]}
                    onChange={(e) => setAssistants({ ...assistants, [key]: e.target.value })}
                    aria-label={`${key} assistant name`}
                    className="w-full rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs text-white"
                  />
                ))}
                <button
                  type="button"
                  onClick={saveCustomNames}
                  className="w-full rounded-lg bg-cyan-500 py-2 text-xs font-black uppercase text-slate-950 hover:bg-cyan-400"
                >
                  Save Names
                </button>
              </div>
            ) : (
              <>
                <h3 className="text-lg font-black text-cyan-200">{commanderName}</h3>
                <ul className="mt-1 space-y-0.5 text-[11px] text-slate-400">
                  <li>{assistants.architect}</li>
                  <li>{assistants.referee}</li>
                  <li>{assistants.marketing}</li>
                </ul>
                <button
                  type="button"
                  onClick={() => setEditingNames(true)}
                  className="mt-2 text-xs font-bold text-amber-300 underline hover:text-amber-200"
                >
                  Rename Crew
                </button>
              </>
            )}
          </div>

          <div className="mt-4 w-full space-y-2">
            <video
              ref={avatarVideoRef}
              autoPlay
              playsInline
              aria-label="Alien AI live avatar"
              className={`aspect-video w-full rounded-xl border border-amber-400/40 bg-black object-cover ${avatarLive ? "" : "hidden"}`}
            />
            <p className="text-center text-[11px] text-amber-200">{avatarStatus}</p>
            <button
              type="button"
              onClick={toggleLiveAvatar}
              disabled={avatarConnecting}
              className="w-full rounded-xl border border-amber-400/40 bg-amber-500/15 py-2 text-xs font-extrabold uppercase tracking-wider text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
            >
              {avatarConnecting ? "Connecting..." : avatarLive ? "Stop Live Avatar" : "Start Live Avatar Video"}
            </button>
          </div>

          <div className="mt-4 w-full">
            {cameraOn ? (
              <video
                ref={founderVideoRef}
                autoPlay
                muted
                playsInline
                className="aspect-video w-full rounded-xl border border-cyan-400/40 bg-black object-cover"
              />
            ) : null}
            <button
              type="button"
              onClick={toggleFounderCamera}
              className="mt-2 w-full rounded-xl border border-cyan-400/40 bg-cyan-500/15 py-2 text-xs font-extrabold uppercase tracking-wider text-cyan-200 hover:bg-cyan-500/25"
            >
              {cameraOn ? "Turn Camera Off" : "Turn Camera On"}
            </button>
          </div>
        </div>

        {/* Right: Engine tabs + chat */}
        <div className="flex flex-col gap-4 lg:col-span-7">
          <div className="flex flex-wrap gap-2">
            {MODE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  mode === tab.id
                    ? "border-cyan-400 bg-cyan-500/25 text-cyan-100"
                    : "border-white/15 bg-white/[0.04] text-slate-300 hover:border-cyan-400/50"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex h-80 flex-col gap-3 overflow-y-auto rounded-2xl border border-white/10 bg-black/40 p-4">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`max-w-[90%] rounded-xl px-3.5 py-2.5 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "self-end bg-cyan-500/20 text-cyan-50"
                    : "self-start border border-white/10 bg-white/[0.05] text-slate-100"
                }`}
              >
                {m.engine ? (
                  <p className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">{m.engine}</p>
                ) : null}
                <p className="whitespace-pre-wrap">{m.content}</p>
              </div>
            ))}
            {loading ? <p className="text-xs text-slate-400">Alien AI is thinking...</p> : null}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Command the Cosmic Boardroom..."
              aria-label="Message to Alien AI"
              className="flex-1 rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="rounded-xl bg-cyan-500 px-4 py-2.5 text-xs font-black uppercase text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              Send
            </button>
          </form>
        </div>
      </div>

      {/* Social broadcast */}
      <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
        <h4 className="text-sm font-extrabold uppercase tracking-wider text-amber-300">Social Broadcast</h4>
        <div className="flex flex-wrap gap-2">
          {SOCIAL_PLATFORMS.map((s) => {
            const on = connectedSocials[s.id];
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                onClick={() => setConnectedSocials({ ...connectedSocials, [s.id]: !on })}
                className={`rounded-full border px-3 py-1 text-xs font-bold ${s.color} ${on ? "bg-white/10" : "opacity-40"}`}
              >
                {s.name}
              </button>
            );
          })}
        </div>
        <textarea
          value={broadcastText}
          onChange={(e) => setBroadcastText(e.target.value)}
          rows={3}
          placeholder="Write a caption to broadcast to the selected channels..."
          aria-label="Broadcast caption"
          className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-cyan-400 focus:outline-none"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={triggerSocialBroadcast}
            disabled={broadcasting || !broadcastText.trim()}
            className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black uppercase text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            {broadcasting ? "Broadcasting..." : "Broadcast"}
          </button>
          {broadcastStatus ? <p className="text-xs text-slate-300">{broadcastStatus}</p> : null}
        </div>
      </div>
    </div>
  );
}

