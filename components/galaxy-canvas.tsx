'use client'

import { useEffect, useRef } from 'react'

type RGB = readonly [number, number, number]

type Star = {
  x: number
  y: number
  size: number
  depth: number
  phase: number
  twinkle: number
  fill: string
  sprite: number
  flare: boolean
}

type Stardust = {
  x: number
  y: number
  bx: number
  by: number
  vx: number
  vy: number
  size: number
  depth: number
  phase: number
  twinkle: number
  fill: string
  sprite: number
}

type Input = { scroll: number }

type Meteor = { x: number; y: number; vx: number; vy: number; born: number; tint: number }

type Scene = {
  width: number
  height: number
  dpr: number
  nebula: HTMLCanvasElement
  sprites: HTMLCanvasElement[]
  stardust: Stardust[]
  stars: Star[]
}

// Canvas can't read the oklch design tokens directly. These are natural stellar colors: real stars
// run from blue-white to warm orange, and the dust and glow in a deep-space photo stay muted.
const BG_RGB: RGB = [3, 4, 10]
const BACKGROUND = `rgb(${BG_RGB.join(', ')})`
const VIOLET: RGB = [118, 126, 196]
const CYAN: RGB = [156, 196, 240]
const INDIGO: RGB = [58, 72, 138]
const MAGENTA: RGB = [196, 128, 132]
const ORANGE: RGB = [255, 198, 122]
const WARM: RGB = [255, 238, 212]
const STAR_WHITE: RGB = [240, 244, 255]

const PULSE_SECONDS = 5.5
const MAX_DPR = 1.5

function rgba([r, g, b]: RGB, a: number) {
  return `rgba(${r}, ${g}, ${b}, ${a})`
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
}

function seeded(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function gaussian(rand: () => number) {
  return (rand() + rand() + rand() + rand() - 2) / 2
}

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(width))
  canvas.height = Math.max(1, Math.ceil(height))
  return canvas
}

function softBlob(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: RGB, alpha: number) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r)
  g.addColorStop(0, rgba(color, alpha))
  g.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(x - r, y - r, r * 2, r * 2)
}

// A Milky Way band: a diagonal sweep of unresolved starlight with dark dust lanes cut through it
// and a warm bulge, over a faint cool glow. Built once per resize, then blitted every frame.
function buildNebula(width: number, height: number, dpr: number, rand: () => number) {
  const canvas = makeCanvas(width * dpr, height * dpr)
  const ctx = canvas.getContext('2d')!
  ctx.scale(dpr, dpr)
  ctx.globalCompositeOperation = 'lighter'
  const span = Math.hypot(width, height)

  const angle = -0.52
  const ax = Math.cos(angle)
  const ay = Math.sin(angle)
  const cx = width * 0.55
  const cy = height * 0.48
  const bandWidth = span * 0.075
  const at = (along: number, across: number) => ({
    x: cx + ax * along - ay * across,
    y: cy + ay * along + ax * across,
  })

  softBlob(ctx, width * 0.2, height * 0.9, span * 0.5, INDIGO, 0.05)
  softBlob(ctx, width * 0.85, height * 0.1, span * 0.45, INDIGO, 0.04)

  for (let i = 0; i < 130; i++) {
    const along = (rand() - 0.5) * span * 1.15
    const across = gaussian(rand) * bandWidth * 1.1
    const { x, y } = at(along, across)
    const bulge = Math.exp(-Math.pow(along / (span * 0.2), 2))
    softBlob(ctx, x, y, bandWidth * (0.9 + rand() * 1.4), mix(CYAN, WARM, 0.35 + bulge * 0.4), 0.022 + bulge * 0.034)
  }
  softBlob(ctx, cx, cy, span * 0.14, ORANGE, 0.09)
  softBlob(ctx, cx, cy, span * 0.07, WARM, 0.1)

  const grains = Math.min(42000, Math.round(width * height * 0.034))
  for (let i = 0; i < grains; i++) {
    const along = (rand() - 0.5) * span * 1.2
    const bulge = Math.exp(-Math.pow(along / (span * 0.22), 2))
    const across = gaussian(rand) * bandWidth * (0.75 + bulge * 0.5)
    const { x, y } = at(along, across)
    const color = rand() < 0.18 ? mix(STAR_WHITE, ORANGE, 0.6) : rand() < 0.35 ? mix(STAR_WHITE, CYAN, 0.5) : STAR_WHITE
    const density = 1 - Math.min(1, Math.abs(across) / (bandWidth * 2.2))
    ctx.fillStyle = rgba(color, (0.08 + rand() * 0.42) * (0.3 + density * 0.7))
    const size = 0.35 + rand() * rand() * 0.9
    ctx.fillRect(x, y, size, size)
  }

  // Dust lanes absorb the light behind them, which is what gives the band its mottled, 3D look.
  ctx.globalCompositeOperation = 'destination-out'
  for (let i = 0; i < 26; i++) {
    const along = (rand() - 0.5) * span * 1.1
    const across = gaussian(rand) * bandWidth * 0.55
    const length = 6 + Math.floor(rand() * 9)
    const heading = angle + (rand() - 0.5) * 0.7
    let px = at(along, across).x
    let py = at(along, across).y
    for (let k = 0; k < length; k++) {
      px += Math.cos(heading) * bandWidth * 0.32 + (rand() - 0.5) * 6
      py += Math.sin(heading) * bandWidth * 0.32 + (rand() - 0.5) * 6
      softBlob(ctx, px, py, bandWidth * (0.25 + rand() * 0.45), [0, 0, 0], 0.1 + rand() * 0.12)
    }
  }
  ctx.globalCompositeOperation = 'source-over'
  return canvas
}

function buildSprite(color: RGB) {
  const canvas = makeCanvas(64, 64)
  const ctx = canvas.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, rgba(STAR_WHITE, 0.9))
  g.addColorStop(0.18, rgba(color, 0.55))
  g.addColorStop(1, rgba(color, 0))
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return canvas
}

function buildScene(width: number, height: number): Scene {
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
  const rand = seeded(0xd6a1)
  const starCount = Math.min(1800, Math.round((width * height) / 1100))
  const stars: Star[] = Array.from({ length: starCount }, () => {
    const depth = 0.15 + rand() * 0.85
    const roll = rand()
    const [color, sprite]: [RGB, number] =
      roll < 0.52
        ? [STAR_WHITE, 0]
        : roll < 0.7
          ? [mix(STAR_WHITE, CYAN, 0.55), 1]
          : roll < 0.88
            ? [mix(STAR_WHITE, ORANGE, 0.45), 3]
            : [mix(STAR_WHITE, MAGENTA, 0.5), 2]
    return {
      x: rand() * width,
      y: rand() * height,
      size: 0.4 + depth * depth * 1.5,
      depth,
      phase: rand() * Math.PI * 2,
      twinkle: 0.6 + rand() * 2.4,
      fill: rgba(color, 1),
      sprite,
      flare: depth > 0.9 && rand() < 0.12,
    }
  })

  const stardustCount = Math.min(520, Math.round((width * height) / 3600))
  const dustTints: RGB[] = [STAR_WHITE, STAR_WHITE, mix(STAR_WHITE, CYAN, 0.45), mix(STAR_WHITE, VIOLET, 0.4), mix(WARM, ORANGE, 0.5)]
  const stardust: Stardust[] = Array.from({ length: stardustCount }, () => {
    const depth = 0.2 + rand() * 0.8
    const angle = rand() * Math.PI * 2
    const drift = 2 + rand() * 7
    return {
      x: rand() * width,
      y: rand() * height,
      bx: Math.cos(angle) * drift * depth,
      by: Math.sin(angle) * drift * depth - 1.5 * depth,
      vx: 0,
      vy: 0,
      size: 0.7 + depth * 1.6,
      depth,
      phase: rand() * Math.PI * 2,
      twinkle: 0.8 + rand() * 2.2,
      fill: rgba(dustTints[Math.floor(rand() * dustTints.length)], 1),
      sprite: Math.floor(rand() * 4),
    }
  })

  return {
    width,
    height,
    dpr,
    nebula: buildNebula(width, height, dpr, rand),
    sprites: [buildSprite(VIOLET), buildSprite(CYAN), buildSprite(MAGENTA), buildSprite(ORANGE)],
    stardust,
    stars,
  }
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  time: number,
  delta: number,
  parallax: { x: number; y: number },
  meteor: Meteor | null,
  input: Input,
) {
  const { width, height, dpr } = scene
  const breath = 0.5 + 0.5 * Math.sin((time / (PULSE_SECONDS * 1.7)) * Math.PI * 2 + 1.3)

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = BACKGROUND
  ctx.fillRect(0, 0, width, height)

  ctx.globalCompositeOperation = 'lighter'
  ctx.globalAlpha = 0.92 + breath * 0.08
  ctx.drawImage(scene.nebula, parallax.x * 6, parallax.y * 4, width, height)

  for (const star of scene.stars) {
    star.x -= star.depth * 2.2 * delta
    if (star.x < -4) star.x += width + 8
    const sx = star.x + parallax.x * star.depth * 18
    const scrolled = (((star.y - input.scroll * star.depth * 0.08) % height) + height) % height
    const sy = scrolled + parallax.y * star.depth * 12
    const shimmer = 0.8 + 0.2 * Math.sin(time * star.twinkle + star.phase)
    const alpha = (0.25 + star.depth * 0.6) * shimmer
    ctx.globalAlpha = alpha
    ctx.fillStyle = star.fill
    ctx.fillRect(sx, sy, star.size, star.size)
    if (star.flare) {
      ctx.globalAlpha = alpha * 0.4
      ctx.drawImage(scene.sprites[star.sprite], sx + star.size / 2 - 11, sy + star.size / 2 - 11, 22, 22)
    }
  }

  ctx.globalCompositeOperation = 'lighter'

  const damping = Math.pow(0.06, delta)
  for (const d of scene.stardust) {
    const sx = d.x + parallax.x * d.depth * 26
    const sy = d.y + parallax.y * d.depth * 18
    d.x += (d.bx + d.vx) * delta
    d.y += (d.by + d.vy) * delta
    d.vx *= damping
    d.vy *= damping
    if (d.x < -6) d.x += width + 12
    else if (d.x > width + 6) d.x -= width + 12
    if (d.y < -6) d.y += height + 12
    else if (d.y > height + 6) d.y -= height + 12

    const twinkle = 0.55 + 0.45 * Math.sin(time * d.twinkle + d.phase)
    const alpha = Math.min(1, (0.2 + 0.45 * d.depth) * twinkle)
    const size = d.size
    ctx.globalAlpha = alpha
    ctx.fillStyle = d.fill
    ctx.fillRect(sx - size / 2, sy - size / 2, size, size)
  }

  if (meteor) {
    const age = time - meteor.born
    const x = meteor.x + meteor.vx * age
    const y = meteor.y + meteor.vy * age
    const fade = Math.sin(Math.min(1, age / 1.1) * Math.PI)
    const tail = ctx.createLinearGradient(x, y, x - meteor.vx * 0.18, y - meteor.vy * 0.18)
    tail.addColorStop(0, rgba(STAR_WHITE, 0.85 * fade))
    tail.addColorStop(1, rgba(meteor.tint === 0 ? CYAN : meteor.tint === 1 ? MAGENTA : ORANGE, 0))
    ctx.globalAlpha = 1
    ctx.strokeStyle = tail
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x - meteor.vx * 0.18, y - meteor.vy * 0.18)
    ctx.stroke()
  }

  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
}

export function GalaxyCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    const meteorRand = seeded(Date.now() & 0xffff)
    const parallax = { x: 0, y: 0 }
    const pointer = { x: 0, y: 0 }
    const input: Input = { scroll: window.scrollY }
    let scene: Scene
    let frame = 0
    let last = 0
    let time = 0
    let meteor: Meteor | null = null
    let nextMeteor = 6

    const resize = () => {
      const width = window.innerWidth
      const height = window.innerHeight
      scene = buildScene(width, height)
      canvas.width = Math.round(width * scene.dpr)
      canvas.height = Math.round(height * scene.dpr)
      if (motionQuery.matches) drawFrame(ctx, scene, 0, 0, parallax, null, input)
    }

    const tick = (now: number) => {
      const delta = last ? Math.min(0.05, (now - last) / 1000) : 0
      last = now
      time += delta
      parallax.x += (pointer.x - parallax.x) * 0.04
      parallax.y += (pointer.y - parallax.y) * 0.04

      if (meteor && time - meteor.born > 1.2) meteor = null
      if (!meteor && time > nextMeteor) {
        const speed = 700 + meteorRand() * 400
        const angle = 0.35 + meteorRand() * 0.35
        meteor = {
          x: scene.width * (0.2 + meteorRand() * 0.7),
          y: scene.height * meteorRand() * 0.35,
          vx: -Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          born: time,
          tint: 0,
        }
        nextMeteor = time + 5 + meteorRand() * 8
      }

      drawFrame(ctx, scene, time, delta, parallax, meteor, input)
      frame = requestAnimationFrame(tick)
    }

    const start = () => {
      cancelAnimationFrame(frame)
      if (motionQuery.matches || document.hidden) {
        drawFrame(ctx, scene, time, 0, parallax, null, input)
        return
      }
      last = 0
      frame = requestAnimationFrame(tick)
    }

    // Rebuilding the scene renders thousands of particles, so wait for resizing to settle and
    // ignore small height changes such as mobile browser toolbars sliding in and out.
    let resizeTimer: ReturnType<typeof setTimeout> | undefined
    const onResize = () => {
      clearTimeout(resizeTimer)
      resizeTimer = setTimeout(() => {
        const sameWidth = window.innerWidth === scene.width
        if (sameWidth && Math.abs(window.innerHeight - scene.height) < 120) return
        resize()
        start()
      }, 200)
    }

    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return
      pointer.x = (event.clientX / window.innerWidth - 0.5) * 2
      pointer.y = (event.clientY / window.innerHeight - 0.5) * 2
    }
    const onScroll = () => {
      input.scroll = window.scrollY
    }

    resize()
    start()

    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onPointer, { passive: true })
    window.addEventListener('scroll', onScroll, { passive: true })
    document.addEventListener('visibilitychange', start)
    motionQuery.addEventListener('change', start)

    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', start)
      motionQuery.removeEventListener('change', start)
    }
  }, [])

  return <canvas ref={canvasRef} className="absolute inset-0 size-full" />
}
