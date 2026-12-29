'use client'

import { useEffect } from 'react'

const CYCLE_SECONDS = 4.2

type AudioContextCtor = typeof AudioContext

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

/** Brown noise: a rumbling, low "void" texture with no hiss. */
function createBrownNoise(ctx: AudioContext, seconds: number) {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate)
  const data = buffer.getChannelData(0)
  let last = 0
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1
    last = (last + 0.02 * white) / 1.02
    data[i] = last * 3.5
  }
  return buffer
}

/**
 * A synthesized "deep space" ringtone: a sub-bass drone, a slow swell of cosmic noise and a sonar-like
 * ping that dissolves into a long echo. Everything is generated with the Web Audio API, so no audio file
 * has to be shipped or loaded.
 */
class DeepSpaceRingtone {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private timer: number | null = null
  private nodes: AudioNode[] = []
  private sources: (OscillatorNode | AudioBufferSourceNode)[] = []
  private stopped = false
  private gestureCleanup: (() => void) | null = null

  start() {
    const Ctor = getAudioContextCtor()
    if (!Ctor) return
    try {
      this.ctx = new Ctor()
    } catch {
      return
    }
    const ctx = this.ctx
    this.build(ctx)
    this.armResume(ctx)
    void ctx.resume().catch(() => undefined)
    this.scheduleCycle()
    this.timer = window.setInterval(() => this.scheduleCycle(), CYCLE_SECONDS * 1000)
  }

  stop() {
    this.stopped = true
    if (this.timer !== null) window.clearInterval(this.timer)
    this.timer = null
    this.gestureCleanup?.()
    this.gestureCleanup = null
    const ctx = this.ctx
    if (!ctx) return
    const now = ctx.currentTime
    try {
      this.master?.gain.cancelScheduledValues(now)
      this.master?.gain.setTargetAtTime(0, now, 0.08)
    } catch {
      // ignore
    }
    window.setTimeout(() => {
      this.sources.forEach((s) => {
        try {
          s.stop()
        } catch {
          // already stopped
        }
      })
      this.nodes.forEach((n) => n.disconnect())
      void ctx.close().catch(() => undefined)
    }, 400)
    this.ctx = null
  }

  /** Browsers block audio until the person interacts with the page; resume on the first gesture. */
  private armResume(ctx: AudioContext) {
    if (ctx.state === 'running') return
    const resume = () => {
      void ctx.resume().catch(() => undefined)
    }
    const events = ['pointerdown', 'keydown', 'touchstart'] as const
    events.forEach((e) => window.addEventListener(e, resume, { passive: true }))
    this.gestureCleanup = () => events.forEach((e) => window.removeEventListener(e, resume))
  }

  private build(ctx: AudioContext) {
    const master = ctx.createGain()
    master.gain.value = 0.9
    this.master = master

    // Long, dark echo that gives the sound its sense of distance.
    const delay = ctx.createDelay(1.5)
    delay.delayTime.value = 0.62
    const feedback = ctx.createGain()
    feedback.gain.value = 0.52
    const echoTone = ctx.createBiquadFilter()
    echoTone.type = 'lowpass'
    echoTone.frequency.value = 1400
    const wet = ctx.createGain()
    wet.gain.value = 0.7
    delay.connect(echoTone)
    echoTone.connect(feedback)
    feedback.connect(delay)
    echoTone.connect(wet)
    wet.connect(master)
    master.connect(ctx.destination)

    const bus = ctx.createGain()
    bus.gain.value = 1
    bus.connect(master)
    bus.connect(delay)
    this.bus = bus

    // Sub-bass drone: two slightly detuned oscillators beating against each other.
    const droneGain = ctx.createGain()
    droneGain.gain.value = 0.16
    const droneFilter = ctx.createBiquadFilter()
    droneFilter.type = 'lowpass'
    droneFilter.frequency.value = 240
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 0.18
    const lfoDepth = ctx.createGain()
    lfoDepth.gain.value = 0.05
    lfo.connect(lfoDepth)
    lfoDepth.connect(droneGain.gain)
    const droneA = ctx.createOscillator()
    droneA.type = 'sine'
    droneA.frequency.value = 55
    const droneB = ctx.createOscillator()
    droneB.type = 'triangle'
    droneB.frequency.value = 55.7
    droneA.connect(droneFilter)
    droneB.connect(droneFilter)
    droneFilter.connect(droneGain)
    droneGain.connect(bus)

    // Cosmic noise: brown noise through a band-pass that is swept every cycle.
    const noise = ctx.createBufferSource()
    noise.buffer = createBrownNoise(ctx, 4)
    noise.loop = true
    const noiseFilter = ctx.createBiquadFilter()
    noiseFilter.type = 'bandpass'
    noiseFilter.frequency.value = 260
    noiseFilter.Q.value = 3
    const noiseGain = ctx.createGain()
    noiseGain.gain.value = 0
    noise.connect(noiseFilter)
    noiseFilter.connect(noiseGain)
    noiseGain.connect(bus)
    this.noiseFilter = noiseFilter
    this.noiseGain = noiseGain

    ;[lfo, droneA, droneB, noise].forEach((s) => s.start())
    this.sources.push(lfo, droneA, droneB, noise)
    this.nodes.push(master, delay, feedback, echoTone, wet, bus, droneGain, droneFilter, lfoDepth, noiseFilter, noiseGain)
  }

  private bus: GainNode | null = null
  private noiseFilter: BiquadFilterNode | null = null
  private noiseGain: GainNode | null = null

  private scheduleCycle() {
    const ctx = this.ctx
    const bus = this.bus
    if (this.stopped || !ctx || !bus || ctx.state !== 'running') return
    const t = ctx.currentTime + 0.03

    // Swell of cosmic noise that rises and fades with a sweeping filter.
    if (this.noiseGain && this.noiseFilter) {
      this.noiseGain.gain.cancelScheduledValues(t)
      this.noiseGain.gain.setValueAtTime(0.0001, t)
      this.noiseGain.gain.exponentialRampToValueAtTime(0.5, t + 1.6)
      this.noiseGain.gain.exponentialRampToValueAtTime(0.0001, t + 3.8)
      this.noiseFilter.frequency.cancelScheduledValues(t)
      this.noiseFilter.frequency.setValueAtTime(180, t)
      this.noiseFilter.frequency.exponentialRampToValueAtTime(900, t + 1.8)
      this.noiseFilter.frequency.exponentialRampToValueAtTime(220, t + 3.8)
    }

    // Two sonar pings, the second a fifth lower, each decaying into the echo.
    this.ping(bus, t + 0.2, 740, 0.22)
    this.ping(bus, t + 0.95, 494, 0.16)

    // A soft low "whoom" that closes each cycle.
    this.whoom(bus, t + 1.7)
  }

  private ping(bus: GainNode, at: number, freq: number, level: number) {
    const ctx = this.ctx
    if (!ctx) return
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(freq, at)
    osc.frequency.exponentialRampToValueAtTime(freq * 0.78, at + 1.2)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(level, at + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.3)
    osc.connect(gain)
    gain.connect(bus)
    osc.start(at)
    osc.stop(at + 1.4)
    osc.onended = () => {
      osc.disconnect()
      gain.disconnect()
    }
  }

  private whoom(bus: GainNode, at: number) {
    const ctx = this.ctx
    if (!ctx) return
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(110, at)
    osc.frequency.exponentialRampToValueAtTime(41, at + 1.8)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.38, at + 0.25)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 2)
    osc.connect(gain)
    gain.connect(bus)
    osc.start(at)
    osc.stop(at + 2.1)
    osc.onended = () => {
      osc.disconnect()
      gain.disconnect()
    }
  }
}

/** Plays the deep space ringtone for as long as `active` is true, then fades out and releases the audio. */
export function useDeepSpaceRingtone(active: boolean) {
  useEffect(() => {
    if (!active) return
    const ringtone = new DeepSpaceRingtone()
    ringtone.start()
    return () => ringtone.stop()
  }, [active])
}
