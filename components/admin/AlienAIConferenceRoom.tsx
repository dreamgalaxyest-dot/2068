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
