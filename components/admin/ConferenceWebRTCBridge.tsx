"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

export type SpeechRequest = { id: number; text: string };

interface ConferenceWebRTCBridgeProps {
  commanderName: string;
  chiefName: string;
  /** Spoken aloud with the browser voice. Leave null while the live avatar is doing the talking. */
  speech: SpeechRequest | null;
  /** Hands the parent a function that grabs one JPEG frame of the founder, or null when the camera is off. */
  onFrameSource: (capture: (() => string | null) | null) => void;
}

const MAX_SPOKEN_CHARS = 500;

function toSpeakableText(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, "I put the code in the transcript.")
    .replace(/https?:\/\/\S+/g, "link")
    .replace(/[*#_`>|~-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_SPOKEN_CHARS);
}

function describeMediaError(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError") return "Permission denied. Allow camera and microphone in the browser address bar.";
  if (name === "NotFoundError") return "No camera or microphone was found.";
  if (name === "NotReadableError") return "The camera or microphone is in use by another app.";
  return "Could not start the camera or microphone.";
}

/**
 * Boardroom media console. Everything stays in the founder's browser: camera and microphone preview, screen share,
 * the camera frame handed to Alien AI for a message, and spoken replies. Nothing is streamed to another peer.
 */
export default function ConferenceWebRTCBridge({ commanderName, chiefName, speech, onFrameSource }: ConferenceWebRTCBridgeProps) {
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const screenVideoRef = useRef<HTMLVideoElement | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [screenStream, setScreenStream] = useState<MediaStream | null>(null);
  const status = cameraStream ? "Camera live" : screenStream ? "Screen sharing" : "Standby";
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const stopStream = (stream: MediaStream | null) => stream?.getTracks().forEach((t) => t.stop());

  const captureFrame = useCallback((): string | null => {
    const video = cameraVideoRef.current;
    if (!video || video.readyState < 2 || video.videoWidth === 0) return null;
    try {
      const canvas = document.createElement("canvas");
      canvas.width = 480;
      canvas.height = Math.round((480 * video.videoHeight) / video.videoWidth);
      const ctx = canvas.getContext("2d");
      if (!ctx) return null;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.7);
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    onFrameSource(cameraStream ? captureFrame : null);
  }, [cameraStream, captureFrame, onFrameSource]);

  useEffect(() => {
    if (cameraVideoRef.current) cameraVideoRef.current.srcObject = cameraStream;
  }, [cameraStream]);

  useEffect(() => {
    if (screenVideoRef.current) screenVideoRef.current.srcObject = screenStream;
  }, [screenStream]);

  const stopCamera = useCallback(() => {
    stopStream(cameraStreamRef.current);
    cameraStreamRef.current = null;
    setCameraStream(null);
  }, []);

  const startCamera = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("This browser does not support camera access.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false });
      cameraStreamRef.current = stream;
      setCameraStream(stream);
    } catch (err) {
      setError(describeMediaError(err));
    }
  };

  const stopScreen = useCallback(() => {
    stopStream(screenStreamRef.current);
    screenStreamRef.current = null;
    setScreenStream(null);
  }, []);

  const startScreen = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError("This browser does not support screen sharing.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      stream.getVideoTracks()[0]?.addEventListener("ended", stopScreen);
      screenStreamRef.current = stream;
      setScreenStream(stream);
    } catch (err) {
      if (err instanceof DOMException && err.name === "NotAllowedError") return; // the picker was dismissed
      setError("Could not start screen sharing.");
    }
  };

  useEffect(() => {
    if (!voiceEnabled || !speech || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const text = toSpeakableText(speech.text);
    if (!text) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 1.02;
    utterance.onstart = () => setSpeaking(true);
    utterance.onend = () => setSpeaking(false);
    utterance.onerror = () => setSpeaking(false);
    window.speechSynthesis.speak(utterance);
  }, [speech, voiceEnabled]);

  useEffect(() => {
    if (!voiceEnabled && typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }, [voiceEnabled]);

  useEffect(() => {
    return () => {
      stopStream(cameraStreamRef.current);
      stopStream(screenStreamRef.current);
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    };
  }, []);

  return (
    <section aria-label="Boardroom media console" className="rounded-2xl border border-cyan-400/35 bg-[#070c1c] p-4 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`h-2.5 w-2.5 rounded-full ${cameraStream || screenStream ? "bg-emerald-400" : "bg-slate-500"}`}
          />
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-cyan-300">Boardroom media console &bull; {status}</p>
            <p className="text-[11px] text-slate-400">
              {commanderName} &amp; {chiefName} &bull; Local camera, screen share and spoken replies
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={voiceEnabled}
            onClick={() => setVoiceEnabled((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-extrabold uppercase transition ${
              voiceEnabled ? "border-purple-400/40 bg-purple-500/25 text-purple-200" : "border-white/10 bg-white/5 text-slate-400"
            }`}
          >
            {voiceEnabled ? (speaking ? "Speaking" : "Voice on") : "Voice muted"}
          </button>
          <button
            type="button"
            onClick={cameraStream ? stopCamera : startCamera}
            className={`rounded-lg px-3 py-1.5 text-xs font-black uppercase ${
              cameraStream ? "bg-rose-500 text-white hover:bg-rose-400" : "bg-emerald-500 text-slate-950 hover:bg-emerald-400"
            }`}
          >
            {cameraStream ? "Camera off" : "Camera on"}
          </button>
          <button
            type="button"
            onClick={screenStream ? stopScreen : startScreen}
            className="rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-3 py-1.5 text-xs font-extrabold uppercase text-cyan-200 hover:bg-cyan-500/25"
          >
            {screenStream ? "Stop share" : "Share screen"}
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-3 rounded-lg border border-rose-400/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
          {error}
        </p>
      )}

      {(cameraStream || screenStream) && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {cameraStream && (
            <div className="relative overflow-hidden rounded-xl border border-emerald-400/40 bg-black">
              <video ref={cameraVideoRef} autoPlay playsInline muted className="h-44 w-full object-cover" />
              <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                Founder camera (sent with your next message)
              </span>
            </div>
          )}
          {screenStream && (
            <div className="relative overflow-hidden rounded-xl border border-cyan-400/40 bg-black">
              <video ref={screenVideoRef} autoPlay playsInline muted className="h-44 w-full object-contain" />
              <span className="absolute bottom-2 left-2 rounded bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase text-cyan-300">
                Shared screen (local preview)
              </span>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
