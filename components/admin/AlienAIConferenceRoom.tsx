"use client";

import React, { useEffect, useRef, useState } from "react";
import StreamingAvatar, {
  AvatarQuality,
  StreamingEvents,
  TaskType,
} from "@heygen/streaming-avatar";
import ConferenceWebRTCBridge from "@/components/admin/ConferenceWebRTCBridge";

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
  const [chiefName, setChiefName] = useState("Astra (Chief Executive & Nuance Lab Director)");
  const [assistants, setAssistants] = useState<AssistantNames>({
    architect: "Vex (Front-End & Back-End Builder)",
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
  const [avatarStatus, setAvatarStatus] = useState("Astra & Alien AI Online • Tap for Live Lip-Sync");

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
        "Cosmic Boardroom active. Alien AI, Chief Executive Assistant Astra (Nuance Lab Engine), and specialists Vex, Kael, and Lyra are ready. Tap 'Join WebRTC Room' for live voice/video/screen-share or issue a directive below.",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const savedCommander = localStorage.getItem("dg_alien_commander_name");
      const savedChief = localStorage.getItem("dg_alien_chief_name");
      const savedAssistants = localStorage.getItem("dg_alien_assistants");
      if (savedCommander) setCommanderName(savedCommander);
      if (savedChief) setChiefName(savedChief);
      if (savedAssistants) setAssistants(JSON.parse(savedAssistants));
    } catch {}
  }, []);

  const saveCustomNames = () => {
    localStorage.setItem("dg_alien_commander_name", commanderName);
    localStorage.setItem("dg_alien_chief_name", chiefName);
    localStorage.setItem("dg_alien_assistants", JSON.stringify(assistants));
    setEditingNames(false);
  };

  const toggleLiveAvatar = async () => {
    if (avatarLive) {
      await avatarClientRef.current?.stopAvatar().catch(() => {});
      avatarClientRef.current = null;
      setAvatarLive(false);
      setAvatarStatus("Astra & Alien AI Online • Tap for Live Lip-Sync");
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
      alert("Allow camera permission in your browser so Astra & Alien AI can see you during meetings.");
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

    const updated: ChatMessage[] = [...messages, { role: "user", content: text }];
    setMessages(updated);
    setInput("");
    setLoading(true);

    try {
      if (mode === "nuance_lab" || /\b(astra|nuance lab|organize|audit repo)\b/i.test(text)) {
        const res = await fetch("/api/admin/astra-chief", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            task: text,
            commanderName,
            chiefName,
            assistants,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Astra failed");

        setMessages([
          ...updated,
          { role: "assistant", content: data.reply, engine: `${chiefName} • Nuance Lab` },
        ]);
        await speakThroughAvatar(data.reply);
        return;
      }

      if (mode === "frontend_v0" || mode === "backend_architect") {
        const res = await fetch("/api/admin/vex-builder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            task: `[Mode: ${mode}] ${text}`,
            assistantName: assistants.architect,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Vex failed");

        setMessages([
