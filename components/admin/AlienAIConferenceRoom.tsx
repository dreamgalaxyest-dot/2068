"use client";

import React, { useEffect, useRef, useState } from "react";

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

  const [mode, setMode] = useState<EngineMode>("conference");
  const [cameraOn, setCameraOn] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [broadcastText, setBroadcastText] = useState("");
  const [broadcastStatus, setBroadcastStatus] = useState<string | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: "assistant",
      content:
        "Cosmic Boardroom active. My 3 assistants and I are connected to your Neon database, GitHub 2068-main repo, and all 6 company channels (YouTube, Instagram, TikTok, Kick, Twitch, and CapCut). Turn on your camera for our weekly business meeting, or command any engine below.",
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
    } catch {
      // Ignore storage errors
    }
  }, []);

  const saveCustomNames = () => {
    localStorage.setItem("dg_alien_commander_name", commanderName);
    localStorage.setItem("dg_alien_assistants", JSON.stringify(assistants));
    setEditingNames(false);
  };

  const toggleCamera = async () => {
    if (cameraOn) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraOn(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      streamRef.current = stream;
      setCameraOn(true);
      setTimeout(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      }, 50);
    } catch {
      alert("Allow camera permission in your browser so Alien AI can see you during meetings.");
    }
  };

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const captureWebcamFrame = (): string | null => {
    if (!cameraOn || !videoRef.current) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = 360;
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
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

    const contextualUserText = `${text}\n[Active Company Social & Video Channels: ${activeSocialList}]`;

    const updated: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(updated);
    setInput("");
    setLoading(true);

    try {
      const frame = captureWebcamFrame();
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
