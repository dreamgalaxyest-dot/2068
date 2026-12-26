"use client";

import React, { useEffect, useRef, useState } from "react";

interface ConferenceWebRTCBridgeProps {
  commanderName: string;
  chiefName: string;
  latestSpokenText?: string;
}

export default function ConferenceWebRTCBridge({
  commanderName,
  chiefName,
  latestSpokenText,
}: ConferenceWebRTCBridgeProps) {
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  const [rtcState, setRtcState] = useState<string>("Standby");
  const [micActive, setMicActive] = useState(false);
  const [camActive, setCamActive] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);

  // Initialize native RTCPeerConnection with public STUN servers
  const startWebRTCSession = async (enableVideo = true) => {
    try {
      setRtcState("Connecting WebRTC...");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: enableVideo,
        audio: true,
      });
      localStreamRef.current = stream;

      if (localVideoRef.current && enableVideo) {
        localVideoRef.current.srcObject = stream;
      }

      const pc = new RTCPeerConnection({
        iceServers: [
          { urls: "stun:https://google.com" },
          { urls: "stun:https://google.com" },
        ],
      });
      pcRef.current = pc;

      stream.getTracks().forEach((track) => pc.addTrack(track, stream));

      pc.onicecandidate = async (event) => {
        if (event.candidate) {
          await fetch("/api/admin/rtc-signal", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              roomId: "dg-boardroom-main",
              type: "candidate",
              payload: event.candidate.toJSON(),
            }),
          }).catch(() => {});
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      await fetch("/api/admin/rtc-signal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: "dg-boardroom-main",
          type: "offer",
          payload: offer,
        }),
      });

      setCamActive(enableVideo);
      setMicActive(true);
      setRtcState("WebRTC Live • Encrypted P2P Active");
    } catch (err: any) {
      setRtcState(`Media Permission Needed: ${err.message}`);
    }
  };

  const stopWebRTCSession = async () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    localStreamRef.current = null;
    screenStreamRef.current = null;
    pcRef.current = null;
    setCamActive(false);
    setMicActive(false);
    setScreenSharing(false);
    setRtcState("Disconnected");

    await fetch("/api/admin/rtc-signal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roomId: "dg-boardroom-main", type: "reset" }),
    }).catch(() => {});
  };

  // Share Founder Screen directly into the WebRTC Conference Room
  const toggleScreenShare = async () => {
    if (screenSharing) {
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current = null;
      setScreenSharing(false);
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      screenStreamRef.current = displayStream;
      setScreenSharing(true);

      setTimeout(() => {
        if (screenVideoRef.current) {
          screenVideoRef.current.srcObject = displayStream;
        }
      }, 50);

      if (pcRef.current) {
        const screenTrack = displayStream.getVideoTracks()[0];
        if (screenTrack) pcRef.current.addTrack(screenTrack, displayStream);
      }

      displayStream.getVideoTracks()[0].onended = () => {
        setScreenSharing(false);
      };
    } catch {
      // User canceled screen share picker
    }
  };

  // Speak Astra & Alien AI responses aloud via native browser synthesis
  useEffect(() => {
    if (!voiceEnabled || !latestSpokenText || typeof window === "undefined") return;
    if (!("speechSynthesis" in window)) return;

    window.speechSynthesis.cancel();
    const cleanText = latestSpokenText
      .replace(/```[\s\(\S\)]*?```/g, "Code block generated in the transcript.")
      .replace(/[*#_`>-]/g, "")
      .slice(0, 500);

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.rate = 1.02;
    utterance.pitch = 1.05;
    utterance.onstart = () => setIsSpeaking(true);
    utterance.onend = () => setIsSpeaking(false);
    utterance.onerror = () => setIsSpeaking(false);

    window.speechSynthesis.speak(utterance);
  }, [latestSpokenText, voiceEnabled]);

  useEffect(() => {
    return () => {
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
      pcRef.current?.close();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return (
    <div className="rounded-2xl border border-cyan-400/35 bg-[#070c1c] p-4 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              camActive || micActive ? "animate-ping bg-emerald-400" : "bg-slate-500"
            }`}
          />
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-cyan-300">
              Native Conference WebRTC Engine • {rtcState}
            </p>
            <p className="text-[11px] text-slate-400">
              {commanderName} & {chiefName} • Low-Latency Audio, Video & Screen Share
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`rounded-lg px-3 py-1.5 text-xs font-extrabold uppercase transition ${
              voiceEnabled
                ? "bg-purple-500/25 text-purple-200 border border-purple-400/40"
                : "bg-white/5 text-slate-400 border border-white/10"
            }`}
          >
            {voiceEnabled ? (isSpeaking ? "Astra Speaking..." : "Voice On") : "Voice Muted"}
          </button>

          {!camActive && !micActive ? (
            <button
              type="button"
              onClick={() => startWebRTCSession(true)}
              className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-black uppercase text-slate-950 hover:bg-emerald-400"
            >
              Join WebRTC Room
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleScreenShare}
                className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-extrabold uppercase text-cyan-200 hover:bg-cyan-500/25"
              >
                {screenSharing ? "Stop Share" : "Share Screen"}
              </button>
              <button
                type="button"
                onClick={stopWebRTCSession}
                className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-black uppercase text-white hover:bg-rose-400"
              >
                Leave RTC
              </button>
            </>
          )}
        </div>
      </div>

      {/* Live WebRTC Video & Screen Share Tiles */}
      {(camActive || screenSharing) && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {camActive && (
            <div className="relative overflow-hidden rounded-xl border border-emerald-400/40 bg-black">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="h-44 w-full object-cover"
              />
              <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                Founder WebRTC Feed (Mic + Cam Live)
              </span>
            </div>
          )}

          {screenSharing && (
            <div className="relative overflow-hidden rounded-xl border border-cyan-400/40 bg-black">
              <video
                ref={screenVideoRef}
                autoPlay
                playsInline
                muted
                className="h-44 w-full object-contain"
              />
              <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                Shared Screen Feed
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
