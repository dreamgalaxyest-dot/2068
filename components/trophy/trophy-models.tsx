'use client'

import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls } from '@react-three/drei'

export type TrophyKind = 'silver' | 'gold' | 'ring' | 'mvp' | 'rookie'

const TEXTURE_PATHS = {
  silver: '/textures/silver-nova-face.png',
  gold: '/textures/supernova-gold-face.png',
  mvp: '/textures/mvp-base-plate.png',
  rookie: '/textures/rookie-base-plate.png',
} as const

const OBSIDIAN = { color: '#0b0a16', metalness: 0.78, roughness: 0.24, envMapIntensity: 1.5 } as const

const BRUSHED_SILVER = { color: '#cfd7e6', metalness: 0.96, roughness: 0.3, envMapIntensity: 1.7 } as const
const COSMIC_GOLD = { color: '#f2c14e', metalness: 1, roughness: 0.14, envMapIntensity: 2 } as const
const POLISHED_GOLD = { color: '#ffe6a3', metalness: 1, roughness: 0.08, envMapIntensity: 2.3 } as const

/** Loads a texture from /public/textures. A missing file resolves to null so callers can use a procedural fallback. */
function useOptionalTexture(url: string): THREE.Texture | null {
  const [texture, setTexture] = useState<THREE.Texture | null>(null)
  useEffect(() => {
    let cancelled = false
    const loader = new THREE.TextureLoader()
    loader.load(
      url,
      (loaded) => {
        if (cancelled) {
          loaded.dispose()
          return
        }
        loaded.colorSpace = THREE.SRGBColorSpace
        loaded.anisotropy = 8
        setTexture(loaded)
      },
      undefined,
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [url])
  return texture
}

function canvasTexture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (ctx) draw(ctx)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 8
  return texture
}

/** Disposes a texture as soon as it is replaced or the model unmounts. */
function useDisposedTexture<T extends THREE.Texture>(texture: T): T {
  useEffect(() => () => texture.dispose(), [texture])
  return texture
}

const rand = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

type Palette = { core: string; mid: string; edge: string; accent: string }

const VIOLET_NEBULA: Palette = { core: 'rgba(196,181,253,0.85)', mid: 'rgba(124,58,237,0.45)', edge: 'rgba(37,99,235,0.16)', accent: '#c4b5fd' }
const GOLD_NEBULA: Palette = { core: 'rgba(255,236,179,0.85)', mid: 'rgba(245,158,11,0.4)', edge: 'rgba(124,58,237,0.18)', accent: '#f5d98a' }
const SILVER_NEBULA: Palette = { core: 'rgba(224,242,254,0.85)', mid: 'rgba(99,102,241,0.4)', edge: 'rgba(14,165,233,0.16)', accent: '#c7d2fe' }

function drawNebula(ctx: CanvasRenderingContext2D, size: number, palette: Palette) {
  ctx.clearRect(0, 0, size, size)
  const clouds: [number, number, number, string][] = [
    [0.5, 0.5, 0.48, palette.mid],
    [0.36, 0.42, 0.3, palette.core],
    [0.66, 0.58, 0.32, palette.edge],
    [0.6, 0.34, 0.22, palette.accent],
  ]
  for (const [cx, cy, r, color] of clouds) {
    const g = ctx.createRadialGradient(cx * size, cy * size, 0, cx * size, cy * size, r * size)
    g.addColorStop(0, color)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  for (let i = 0; i < 160; i++) {
    const x = rand(i * 3.1) * size
    const y = rand(i * 7.7 + 4) * size
    const r = 0.4 + rand(i * 1.3) * 1.4
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rand(i * 2.2) * 0.6})`
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Circular DG galaxy emblem: dark cosmos, twin spiral arms, nebula glow and the DG monogram. */
function drawGalaxyEmblem(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, accent: string, accent2: string) {
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = '#05040f'
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2)

  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, r)
  glow.addColorStop(0, 'rgba(221,214,254,0.95)')
  glow.addColorStop(0.28, accent)
  glow.addColorStop(0.62, 'rgba(76,29,149,0.55)')
  glow.addColorStop(1, 'rgba(5,4,15,0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()

  // Twin spiral star arms.
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 360; i++) {
      const t = i / 360
      const angle = t * Math.PI * 3.4 + arm * Math.PI
      const rr = t * r * 0.92
      const jitter = rand(i * 1.7 + arm * 9) - 0.5
      const x = cx + Math.cos(angle) * rr + jitter * r * 0.1
      const y = cy + Math.sin(angle) * rr * 0.62 + jitter * r * 0.07
      ctx.fillStyle = i % 7 === 0 ? accent2 : `rgba(255,255,255,${0.2 + (1 - t) * 0.7})`
      ctx.beginPath()
      ctx.arc(x, y, 0.6 + (1 - t) * 1.7, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // Orbiting star ellipses.
  ctx.strokeStyle = 'rgba(255,255,255,0.4)'
  ctx.lineWidth = Math.max(1.5, r * 0.014)
  ctx.beginPath()
  ctx.ellipse(cx, cy, r * 0.88, r * 0.32, -0.5, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = accent2
  ctx.beginPath()
  ctx.ellipse(cx, cy, r * 0.82, r * 0.28, 0.7, 0, Math.PI * 2)
  ctx.stroke()

  // DG monogram.
  ctx.shadowColor = 'rgba(0,0,0,0.75)'
  ctx.shadowBlur = r * 0.12
  ctx.fillStyle = '#ffffff'
  ctx.font = `900 ${Math.round(r * 0.72)}px "Trebuchet MS", sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('DG', cx, cy + r * 0.04)
  ctx.shadowBlur = 0
  ctx.restore()

  ctx.strokeStyle = accent
  ctx.lineWidth = Math.max(2, r * 0.08)
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.96, 0, Math.PI * 2)
  ctx.stroke()
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'
  ctx.lineWidth = Math.max(1, r * 0.025)
  ctx.beginPath()
  ctx.arc(cx, cy, r * 0.84, 0, Math.PI * 2)
  ctx.stroke()
}

function useGalaxyTexture(): THREE.CanvasTexture {
  const texture = useMemo(
    () =>
      canvasTexture(512, 512, (ctx) => {
        ctx.clearRect(0, 0, 512, 512)
        drawGalaxyEmblem(ctx, 256, 256, 246, '#a78bfa', '#38bdf8')
      }),
    [],
  )
  return useDisposedTexture(texture)
}

function useNebulaTexture(palette: Palette): THREE.CanvasTexture {
  const texture = useMemo(() => canvasTexture(512, 512, (ctx) => drawNebula(ctx, 512, palette)), [palette])
  return useDisposedTexture(texture)
}

function drawNameplate(ctx: CanvasRenderingContext2D, width: number, height: number, title: string, holder: string | null, accent: string, accentDark: string) {
  const bg = ctx.createLinearGradient(0, 0, width, height)
  bg.addColorStop(0, '#07060f')
  bg.addColorStop(0.5, '#140f30')
  bg.addColorStop(1, '#07060f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, width, height)

  const lines = Math.max(4, Math.round(height * 0.035))
  for (let i = 0; i < lines; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.025)' : 'rgba(0,0,0,0.12)'
    ctx.fillRect(0, (i * height) / lines, width, height / lines / 2)
  }

  ctx.strokeStyle = accent
  ctx.lineWidth = Math.max(4, height * 0.045)
  ctx.strokeRect(8, 8, width - 16, height - 16)
  ctx.strokeStyle = accentDark
  ctx.lineWidth = Math.max(1.5, height * 0.012)
  ctx.strokeRect(18, 18, width - 36, height - 36)

  // Corner star studs.
  for (const [x, y] of [
    [24, 24],
    [width - 24, 24],
    [24, height - 24],
    [width - 24, height - 24],
  ]) {
    ctx.fillStyle = accent
    ctx.beginPath()
    ctx.arc(x, y, height * 0.03, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = accent
  ctx.font = `700 ${Math.round(height * 0.2)}px "Trebuchet MS", sans-serif`
  ctx.fillText(title.toUpperCase(), width / 2, height * 0.32)

  ctx.strokeStyle = 'rgba(255,255,255,0.22)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(width * 0.14, height * 0.48)
  ctx.lineTo(width * 0.86, height * 0.48)
  ctx.stroke()

  ctx.fillStyle = '#f8fafc'
  ctx.shadowColor = accent
  ctx.shadowBlur = height * 0.09
  ctx.font = `800 ${Math.round(height * 0.24)}px "Trebuchet MS", sans-serif`
  const label = holder?.trim() ? holder.trim().slice(0, 28).toUpperCase() : 'UNCLAIMED'
  ctx.fillText(`CURRENT HOLDER: ${label}`, width / 2, height * 0.7)
  ctx.shadowBlur = 0
}

function useNameplateTexture(title: string, holder: string | null, accent: string, accentDark: string): THREE.CanvasTexture {
  const texture = useMemo(
    () => canvasTexture(768, 160, (ctx) => drawNameplate(ctx, 768, 160, title, holder, accent, accentDark)),
    [title, holder, accent, accentDark],
  )
  return useDisposedTexture(texture)
}

/** Embossed circular BR crest used as a 3D medallion on pedestals and frames. */
function useCrestBadgeTexture(accent: string): THREE.CanvasTexture {
  const texture = useMemo(
    () =>
      canvasTexture(256, 256, (ctx) => {
      ctx.clearRect(0, 0, 256, 256)
      ctx.beginPath()
      ctx.arc(128, 128, 122, 0, Math.PI * 2)
      ctx.clip()
      const bg = ctx.createRadialGradient(128, 110, 10, 128, 128, 130)
      bg.addColorStop(0, '#2a1b5e')
      bg.addColorStop(0.6, '#0d0a24')
      bg.addColorStop(1, '#05040f')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 256, 256)
      for (let i = 0; i < 70; i++) {
        ctx.fillStyle = `rgba(255,255,255,${0.3 + rand(i * 5.3) * 0.6})`
        ctx.beginPath()
        ctx.arc(rand(i * 2.9 + 1) * 256, rand(i * 6.1 + 3) * 256, 0.5 + rand(i) * 1.1, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.strokeStyle = accent
      ctx.lineWidth = 10
      ctx.beginPath()
      ctx.arc(128, 128, 116, 0, Math.PI * 2)
      ctx.stroke()
      ctx.strokeStyle = 'rgba(255,255,255,0.4)'
      ctx.lineWidth = 2.5
      ctx.beginPath()
      ctx.arc(128, 128, 102, 0, Math.PI * 2)
      ctx.stroke()
      ctx.fillStyle = '#ffffff'
      ctx.shadowColor = 'rgba(0,0,0,0.8)'
      ctx.shadowBlur = 10
      ctx.font = '900 100px "Trebuchet MS", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('BR', 128, 116)
      ctx.shadowBlur = 0
      ctx.fillStyle = accent
      ctx.font = '700 17px "Trebuchet MS", sans-serif'
      ctx.fillText('BRAGGING RIGHTS', 128, 190)
      ctx.fillStyle = 'rgba(255,255,255,0.72)'
      ctx.font = '600 12px "Trebuchet MS", sans-serif'
      ctx.fillText('DREAM GALAXY EST', 128, 212)
      }),
    [accent],
  )
  return useDisposedTexture(texture)
}

/** Silk-screened championship shank text wrapped on the ring band. */
function useShankTexture(text: string, accent: string): THREE.CanvasTexture {
  const texture = useMemo(
    () =>
      canvasTexture(384, 128, (ctx) => {
      const bg = ctx.createLinearGradient(0, 0, 0, 128)
      bg.addColorStop(0, '#8a6416')
      bg.addColorStop(0.35, '#ffe6a3')
      bg.addColorStop(0.6, '#c9992f')
      bg.addColorStop(1, '#7a5712')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 384, 128)
      ctx.fillStyle = 'rgba(20,12,2,0.88)'
      ctx.font = '800 46px "Trebuchet MS", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(text, 192, 60)
      ctx.strokeStyle = accent
      ctx.lineWidth = 6
      ctx.beginPath()
      ctx.moveTo(40, 104)
      ctx.lineTo(344, 104)
      ctx.stroke()
      }),
    [text, accent],
  )
  return useDisposedTexture(texture)
}

/** Procedural replacement for the optional plaque face textures: DG galaxy emblem behind an embossed BR crest. */
function useCrestFace(tier: 'silver' | 'gold'): THREE.CanvasTexture {
  const texture = useMemo(
    () =>
      canvasTexture(512, 640, (ctx) => {
      const gold = tier === 'gold'
      const base = ctx.createLinearGradient(0, 0, 512, 640)
      base.addColorStop(0, gold ? '#fff0b8' : '#f4f7ff')
      base.addColorStop(0.5, gold ? '#c99a2e' : '#9aa6bd')
      base.addColorStop(1, gold ? '#ffe9a0' : '#e6ebf5')
      ctx.fillStyle = base
      ctx.fillRect(0, 0, 512, 640)
      ctx.strokeStyle = gold ? '#7a5a12' : '#4b566e'
      ctx.lineWidth = 10
      ctx.strokeRect(26, 26, 460, 588)
      ctx.lineWidth = 3
      ctx.strokeRect(44, 44, 424, 552)

      const inner = ctx.createLinearGradient(0, 70, 0, 520)
      inner.addColorStop(0, '#080618')
      inner.addColorStop(0.55, '#140d34')
      inner.addColorStop(1, '#070512')
      ctx.fillStyle = inner
      ctx.fillRect(70, 70, 372, 450)
      ctx.strokeStyle = gold ? '#e2b53c' : '#aab4c8'
      ctx.lineWidth = 5
      ctx.strokeRect(70, 70, 372, 450)

      // Nebula haze inside the panel.
      const haze = ctx.createRadialGradient(256, 230, 10, 256, 230, 240)
      haze.addColorStop(0, gold ? 'rgba(251,191,36,0.32)' : 'rgba(167,139,250,0.34)')
      haze.addColorStop(0.6, 'rgba(76,29,149,0.16)')
      haze.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = haze
      ctx.fillRect(70, 70, 372, 450)

      // Circular DG galaxy emblem.
      drawGalaxyEmblem(ctx, 256, 226, 132, gold ? '#f5d98a' : '#c4b5fd', gold ? '#fbbf24' : '#38bdf8')

      // Embossed BR crest on top of the emblem.
      ctx.save()
      ctx.shadowColor = 'rgba(0,0,0,0.85)'
      ctx.shadowBlur = 18
      ctx.fillStyle = '#ffffff'
      ctx.font = '900 104px "Trebuchet MS", sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('BR', 256, 232)
      ctx.restore()
      ctx.strokeStyle = gold ? 'rgba(120,86,16,0.8)' : 'rgba(30,41,59,0.65)'
      ctx.lineWidth = 2.5
      ctx.strokeText('BR', 256, 232)

      ctx.fillStyle = gold ? '#ffe9a0' : '#dbeafe'
      ctx.font = '800 30px "Trebuchet MS", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('BRAGGING RIGHTS', 256, 420)
      ctx.fillStyle = gold ? '#f5d98a' : '#c7d2fe'
      ctx.font = '700 22px "Trebuchet MS", sans-serif'
      ctx.fillText('DREAM GALAXY EST', 256, 458)
      ctx.fillStyle = gold ? '#c99a2e' : '#94a3b8'
      ctx.font = '700 20px "Trebuchet MS", sans-serif'
      ctx.fillText(gold ? 'SUPERNOVA GOLD' : 'SILVER NOVA', 256, 492)

      // Engraved win milestone strip.
      ctx.fillStyle = gold ? '#4a3408' : '#2a3347'
      ctx.font = '800 34px "Trebuchet MS", sans-serif'
      ctx.fillText(`${gold ? '500' : '300'} VERIFIED MATCH WINS`, 256, 580)

      // Corner star diamonds.
      for (const [x, y] of [
        [100, 100],
        [412, 100],
        [100, 490],
        [412, 490],
      ]) {
        ctx.fillStyle = gold ? '#fff3c4' : '#eef2ff'
        ctx.beginPath()
        ctx.moveTo(x, y - 9)
        ctx.lineTo(x + 9, y)
        ctx.lineTo(x, y + 9)
        ctx.lineTo(x - 9, y)
        ctx.closePath()
        ctx.fill()
      }
      }),
    [tier],
  )
  return useDisposedTexture(texture)
}

function Float({ children, speed = 1, amount = 0.05 }: { children: React.ReactNode; speed?: number; amount?: number }) {
  const ref = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = Math.sin(clock.elapsedTime * speed) * amount
  })
  return <group ref={ref}>{children}</group>
}

/**
 * Orbiting galaxy halo: a torus ring, a particle stardust trail and faceted star gems that sweep around
 * the model's axis. Every trophy carries at least one, each tilted differently.
 */
function OrbitingHalo({
  radius,
  tube = 0.028,
  ringColor = '#c4b5fd',
  ringEmissive = '#7c3aed',
  ringEmissiveIntensity = 0.9,
  tilt = [0, 0, 0],
  speed = 0.5,
  count = 54,
  particleColor = '#ffffff',
  particleSize = 0.045,
  gems = 0,
  gemColor = '#c4b5fd',
  gemSize = 0.05,
  gemShape = 'octa',
}: {
  radius: number
  tube?: number
  ringColor?: string
  ringEmissive?: string
  ringEmissiveIntensity?: number
  tilt?: [number, number, number]
  speed?: number
  count?: number
  particleColor?: string
  particleSize?: number
  gems?: number
  gemColor?: string
  gemSize?: number
  gemShape?: 'octa' | 'diamond'
}) {
  const group = useRef<THREE.Group>(null)
  const geometry = useMemo(() => {
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2
      const rr = radius + (rand(i * 3.7) - 0.5) * 0.12
      positions[i * 3] = Math.cos(a) * rr
      positions[i * 3 + 1] = (rand(i * 5.1 + 2) - 0.5) * 0.07
      positions[i * 3 + 2] = Math.sin(a) * rr
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return geo
  }, [count, radius])
  useEffect(() => () => geometry.dispose(), [geometry])

  const gemAngles = useMemo(() => Array.from({ length: gems }, (_, i) => (i / Math.max(1, gems)) * Math.PI * 2), [gems])

  useFrame((_, delta) => {
    if (group.current) group.current.rotation.y += delta * speed
  })

  return (
    <group rotation={tilt}>
      <group ref={group}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius, tube, 12, 96]} />
          <meshStandardMaterial
            color={ringColor}
            metalness={0.85}
            roughness={0.18}
            emissive={ringEmissive}
            emissiveIntensity={ringEmissiveIntensity}
            envMapIntensity={1.9}
          />
        </mesh>
        <points geometry={geometry}>
          <pointsMaterial
            color={particleColor}
            size={particleSize}
            sizeAttenuation
            transparent
            opacity={0.92}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </points>
        {gemAngles.map((a, i) => (
          <mesh
            key={i}
            position={[Math.cos(a) * radius, 0, Math.sin(a) * radius]}
            rotation={[0, -a, Math.PI / 4]}
            scale={gemShape === 'diamond' ? [gemSize, gemSize * 1.5, gemSize * 0.45] : gemSize}
          >
            <octahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={gemColor} emissive={gemColor} emissiveIntensity={1.05} metalness={0.3} roughness={0.08} envMapIntensity={2.6} />
          </mesh>
        ))}
      </group>
    </group>
  )
}

function NebulaBackdrop({ palette, position = [0, 1.7, -0.9], scale = 5.2, opacity = 0.9 }: { palette: Palette; position?: [number, number, number]; scale?: number; opacity?: number }) {
  const texture = useNebulaTexture(palette)
  return (
    <sprite position={position} scale={[scale, scale, 1]}>
      <spriteMaterial map={texture} transparent opacity={opacity} depthWrite={false} blending={THREE.AdditiveBlending} />
    </sprite>
  )
}

function CrestMedallion({ position, rotation = [0, 0, 0], accent, size = 0.24 }: { position: [number, number, number]; rotation?: [number, number, number]; accent: string; size?: number }) {
  const texture = useCrestBadgeTexture(accent)
  return (
    <group position={position} rotation={rotation}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[size, size, 0.06, 40]} />
        <meshStandardMaterial color="#17122f" metalness={0.85} roughness={0.25} envMapIntensity={1.6} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.04]}>
        <torusGeometry args={[size, 0.024, 12, 48]} />
        <meshStandardMaterial color={accent} metalness={1} roughness={0.12} envMapIntensity={2.1} />
      </mesh>
      <mesh position={[0, 0, 0.036]}>
        <circleGeometry args={[size * 0.93, 40]} />
        <meshBasicMaterial map={texture} transparent />
      </mesh>
    </group>
  )
}

function GalaxyMedallion({ position, rotation = [0, 0, 0], size = 0.24 }: { position: [number, number, number]; rotation?: [number, number, number]; size?: number }) {
  const galaxy = useGalaxyTexture()
  return (
    <group position={position} rotation={rotation}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[size, size, 0.06, 40]} />
        <meshStandardMaterial color="#17122f" metalness={0.85} roughness={0.25} envMapIntensity={1.6} />
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.04]}>
        <torusGeometry args={[size, 0.022, 12, 48]} />
        <meshStandardMaterial color="#c4b5fd" metalness={1} roughness={0.12} emissive="#7c3aed" emissiveIntensity={0.5} envMapIntensity={2.1} />
      </mesh>
      <mesh position={[0, 0, 0.036]}>
        <circleGeometry args={[size * 0.93, 40]} />
        <meshBasicMaterial map={galaxy} transparent />
      </mesh>
    </group>
  )
}

/** Nameplate with a live-engraved holder line. The texture is redrawn whenever the holder changes. */
function Nameplate({
  position,
  width = 1.3,
  height = 0.28,
  title,
  holder,
  accent,
  accentDark = '#3b2a08',
  rotation = [0, 0, 0],
}: {
  position: [number, number, number]
  width?: number
  height?: number
  title: string
  holder: string | null
  accent: string
  accentDark?: string
  rotation?: [number, number, number]
}) {
  const texture = useNameplateTexture(title, holder, accent, accentDark)
  return (
    <group position={position} rotation={rotation}>
      <mesh>
        <boxGeometry args={[width + 0.08, height + 0.06, 0.06]} />
        <meshStandardMaterial color="#0a0818" metalness={0.8} roughness={0.28} envMapIntensity={1.5} />
      </mesh>
      <mesh position={[0, 0, 0.034]}>
        <planeGeometry args={[width, height]} />
        <meshStandardMaterial map={texture} metalness={0.25} roughness={0.32} envMapIntensity={1.1} />
      </mesh>
    </group>
  )
}

/* ---------------------------------------------------------------------------------------------------------- */
/* 1. Silver Nova & Supernova Gold plaques                                                                     */
/* ---------------------------------------------------------------------------------------------------------- */

function PlaqueModel({ tier, holder }: { tier: 'silver' | 'gold'; holder: string | null }) {
  const gold = tier === 'gold'
  const custom = useOptionalTexture(TEXTURE_PATHS[tier === 'gold' ? 'gold' : 'silver'])
  const fallback = useCrestFace(tier)
  const face = custom ?? fallback
  const galaxy = useGalaxyTexture()
  const accent = gold ? '#f5d98a' : '#c7d2fe'
  const accentDark = gold ? '#3b2a08' : '#1e293b'
  const frameMat = gold ? COSMIC_GOLD : BRUSHED_SILVER
  const palette = gold ? GOLD_NEBULA : SILVER_NEBULA
  const title = gold ? 'SUPERNOVA GOLD PLAQUE' : 'SILVER NOVA PLAQUE'

  return (
    <group position={[0, -1.1, 0]}>
      <NebulaBackdrop palette={palette} position={[0, 2.05, -0.75]} scale={6} opacity={0.95} />

      {/* Obsidian pedestal with metal inlay */}
      <mesh position={[0, 0.14, 0]}>
        <boxGeometry args={[3.5, 0.28, 1.7]} />
        <meshStandardMaterial {...OBSIDIAN} />
      </mesh>
      <mesh position={[0, 0.33, 0]}>
        <boxGeometry args={[3.1, 0.14, 1.4]} />
        <meshStandardMaterial color="#15102e" metalness={0.7} roughness={0.3} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.41, 0]}>
        <boxGeometry args={[3.18, 0.035, 1.48]} />
        <meshStandardMaterial {...frameMat} />
      </mesh>

      {/* Pedestal nameplate */}
      <Nameplate position={[0, 0.14, 0.89]} width={2.6} height={0.24} title={title} holder={holder} accent={accent} accentDark={accentDark} />

      {/* Upright plaque frame */}
      <group position={[0, 1.8, 0]}>
        <mesh>
          <boxGeometry args={[3.0, 2.36, 0.14]} />
          <meshStandardMaterial {...frameMat} />
        </mesh>
        <mesh position={[0, 0, 0.1]}>
          <boxGeometry args={[2.72, 2.08, 0.06]} />
          <meshStandardMaterial color="#07061a" metalness={0.6} roughness={0.35} envMapIntensity={1.2} />
        </mesh>
        <mesh position={[0, 0, 0.14]}>
          <planeGeometry args={[2.56, 1.9]} />
          <meshStandardMaterial map={face} metalness={gold ? 0.85 : 0.8} roughness={gold ? 0.22 : 0.24} envMapIntensity={1.7} />
        </mesh>

        {/* Inner nebula-and-galaxy shimmer overlay in the panel corners */}
        <mesh position={[0, 0.02, 0.16]} visible={false}>
          <circleGeometry args={[0.9, 48]} />
          <meshBasicMaterial map={galaxy} transparent />
        </mesh>

        {/* Corner star gems */}
        {[
          [-1.42, 1.1],
          [1.42, 1.1],
          [-1.42, -1.1],
          [1.42, -1.1],
        ].map(([x, y], i) => (
          <mesh key={i} position={[x, y, 0.12]} scale={[0.07, 0.11, 0.05]}>
            <octahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.1} metalness={0.4} roughness={0.08} envMapIntensity={2.4} />
          </mesh>
        ))}

        {/* Crest medallion crowning the frame */}
        <CrestMedallion position={[0, 1.42, 0.12]} accent={accent} size={0.3} />

        {/* Orbiting galaxy halos around the crest */}
        <group position={[0, 1.42, 0.2]}>
          <OrbitingHalo radius={0.52} tube={0.02} ringColor={accent} ringEmissive={gold ? '#f59e0b' : '#6366f1'} tilt={[0.9, 0, 0.2]} speed={0.55} count={40} gemColor={accent} gems={4} gemSize={0.045} />
          <OrbitingHalo radius={0.7} tube={0.014} ringColor={gold ? '#fde68a' : '#e0e7ff'} ringEmissive="#7c3aed" tilt={[-0.6, 0.4, -0.35]} speed={-0.35} count={52} particleSize={0.038} gems={6} gemColor="#c4b5fd" gemSize={0.038} />
        </group>
      </group>

      {/* Floating star shards */}
      <Float speed={1.3} amount={0.05}>
        <mesh position={[1.55, 3.0, 0.3]} rotation={[0.4, 0.3, 0.2]} scale={[0.09, 0.16, 0.09]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color={accent} emissive={accent} emissiveIntensity={1.2} metalness={0.5} roughness={0.06} envMapIntensity={2.6} />
        </mesh>
      </Float>
      <Float speed={1.1} amount={0.04}>
        <mesh position={[-1.55, 2.7, 0.25]} rotation={[0.2, -0.4, 0.5]} scale={[0.07, 0.12, 0.07]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#c4b5fd" emissive="#8b5cf6" emissiveIntensity={1.15} metalness={0.4} roughness={0.07} envMapIntensity={2.4} />
        </mesh>
      </Float>
      <pointLight position={[0, 2.2, 1.8]} color={gold ? '#fbbf24' : '#a5b4fc'} intensity={1.5} distance={5} />
    </group>
  )
}

/* ---------------------------------------------------------------------------------------------------------- */
/* 2. Dream Galaxy World Championship Ring                                                                      */
/* ---------------------------------------------------------------------------------------------------------- */

function RingModel({ holder }: { holder: string | null }) {
  const galaxy = useGalaxyTexture()
  const palette = GOLD_NEBULA
  const { bandDiamonds, haloDiamonds, bezelGems, vergeGems } = useMemo(() => {
    const onCircle = (n: number, radius: number, phase = 0) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + phase
        return [Math.cos(a) * radius, Math.sin(a) * radius, 0] as [number, number, number]
      })
    return {
      bandDiamonds: onCircle(38, 0.74),
      haloDiamonds: onCircle(22, 0.32),
      bezelGems: onCircle(16, 0.41),
      vergeGems: onCircle(14, 0.56, Math.PI / 14),
    }
  }, [])
  const shankChampion = useShankTexture('WORLD CHAMPION', '#f5d98a')
  const shankEst = useShankTexture('DREAM GALAXY EST', '#c4b5fd')
  const violetNebula = useNebulaTexture(VIOLET_NEBULA)

  return (
    <group position={[0, -1.05, 0]}>
      <NebulaBackdrop palette={palette} position={[0, 1.75, -0.9]} scale={5.6} opacity={0.9} />

      {/* Obsidian cosmic display base */}
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[1.35, 1.5, 0.2, 72]} />
        <meshStandardMaterial {...OBSIDIAN} />
      </mesh>
      <mesh position={[0, 0.21, 0]}>
        <torusGeometry args={[1.35, 0.028, 12, 96]} />
        <meshStandardMaterial color="#c4b5fd" metalness={0.9} roughness={0.16} emissive="#7c3aed" emissiveIntensity={0.8} envMapIntensity={2} />
      </mesh>
      <mesh position={[0, 0.205, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.3, 64]} />
        <meshBasicMaterial map={violetNebula} transparent opacity={0.85} depthWrite={false} blending={THREE.AdditiveBlending} />
      </mesh>
      <mesh position={[0, 0.36, 0]}>
        <cylinderGeometry args={[0.78, 0.92, 0.32, 48]} />
        <meshStandardMaterial color="#15102e" metalness={0.72} roughness={0.3} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.53, 0]}>
        <cylinderGeometry args={[0.52, 0.62, 0.06, 48]} />
        <meshStandardMaterial {...COSMIC_GOLD} />
      </mesh>

      {/* Nameplate */}
      <Nameplate position={[0, 0.2, 1.28]} width={2.35} height={0.24} title="WORLD CHAMPIONSHIP RING" holder={holder} accent="#f5d98a" accentDark="#3b2a08" />

      <CrestMedallion position={[-1.05, 0.28, 0.86]} rotation={[0, -0.55, 0]} accent="#f5d98a" size={0.2} />
      <GalaxyMedallion position={[1.05, 0.28, 0.86]} rotation={[0, 0.55, 0]} size={0.2} />

      <Float speed={1.2} amount={0.045}>
        <group position={[0, 1.55, 0]} rotation={[0.14, 0, -0.08]}>
          {/* Gold band + inner comfort fit */}
          <mesh>
            <torusGeometry args={[0.6, 0.135, 28, 120]} />
            <meshStandardMaterial {...COSMIC_GOLD} />
          </mesh>
          <mesh scale={[1, 1, 1.08]}>
            <torusGeometry args={[0.6, 0.06, 18, 120]} />
            <meshStandardMaterial {...BRUSHED_SILVER} />
          </mesh>

          {/* Diamond encrusted shoulders */}
          {bandDiamonds.map((position, i) => (
            <mesh key={i} position={[position[0] * 1.0, position[1] * 1.0, 0.12]} scale={[1, 1, 0.9]} rotation={[0, 0, (i / 38) * Math.PI * 2]}>
              <octahedronGeometry args={[0.042, 0]} />
              <meshStandardMaterial color="#ffffff" metalness={0.2} roughness={0} emissive="#dbeafe" emissiveIntensity={0.7} envMapIntensity={3} />
            </mesh>
          ))}

          {/* Engraved championship shanks on both sides */}
          <mesh position={[-0.64, 0.02, 0.08]} rotation={[0, -1.05, 0.06]}>
            <planeGeometry args={[0.44, 0.15]} />
            <meshStandardMaterial map={shankChampion} metalness={0.7} roughness={0.25} envMapIntensity={1.6} />
          </mesh>
          <mesh position={[0.64, 0.02, 0.08]} rotation={[0, 1.05, -0.06]}>
            <planeGeometry args={[0.44, 0.15]} />
            <meshStandardMaterial map={shankEst} metalness={0.7} roughness={0.25} envMapIntensity={1.6} />
          </mesh>

          {/* Bezel: gold crown set with cosmic violet gemstones around the DG galaxy logo */}
          <group position={[0, 0.7, 0]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.46, 0.52, 0.16, 48]} />
              <meshStandardMaterial {...COSMIC_GOLD} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.06]}>
              <torusGeometry args={[0.46, 0.045, 16, 72]} />
              <meshStandardMaterial {...POLISHED_GOLD} />
            </mesh>
            {bezelGems.map((position, i) => (
              <mesh key={i} position={[position[0] * 0.94, position[1] * 0.94, 0.12]} scale={[0.058, 0.058, 0.045]}>
                <octahedronGeometry args={[1, 0]} />
                <meshStandardMaterial color="#a78bfa" emissive="#7c3aed" emissiveIntensity={1.3} metalness={0.2} roughness={0.04} envMapIntensity={3} />
              </mesh>
            ))}
            {vergeGems.map((position, i) => (
              <mesh key={i} position={[position[0] * 0.98, position[1] * 0.98, 0.03]} scale={[0.03, 0.03, 0.03]}>
                <octahedronGeometry args={[1, 0]} />
                <meshStandardMaterial color="#ffffff" metalness={0.15} roughness={0} emissive="#dbeafe" emissiveIntensity={0.65} envMapIntensity={3} />
              </mesh>
            ))}
            {/* Circular DG galaxy logo in violet gem setting */}
            <mesh position={[0, 0, 0.135]}>
              <circleGeometry args={[0.29, 48]} />
              <meshBasicMaterial map={galaxy} transparent />
            </mesh>
            <mesh position={[0, 0, 0.145]}>
              <torusGeometry args={[0.295, 0.02, 12, 64]} />
              <meshStandardMaterial {...POLISHED_GOLD} />
            </mesh>
            {/* Halo of tiny diamonds around the bezel */}
            {haloDiamonds.map((position, i) => (
              <mesh key={i} position={[position[0], position[1], 0.16]} scale={0.026}>
                <octahedronGeometry args={[1, 0]} />
                <meshStandardMaterial color="#ffffff" metalness={0.1} roughness={0} emissive="#e0e7ff" emissiveIntensity={0.8} envMapIntensity={3.2} />
              </mesh>
            ))}
            <pointLight position={[0, 0.15, 0.9]} color="#a78bfa" intensity={1.8} distance={3.2} />
          </group>

          {/* Orbiting stardust around the floating ring */}
          <group position={[0, 0.25, 0]}>
            <OrbitingHalo radius={1.02} tube={0.012} ringColor="#f5d98a" ringEmissive="#f59e0b" tilt={[1.15, 0.2, 0.15]} speed={0.4} count={46} particleSize={0.04} gems={4} gemColor="#a78bfa" gemSize={0.035} gemShape="diamond" />
            <OrbitingHalo radius={0.9} tube={0.01} ringColor="#c4b5fd" ringEmissive="#7c3aed" tilt={[-0.9, -0.3, 0.5]} speed={-0.3} count={36} particleSize={0.035} />
          </group>
        </group>
      </Float>

      <Float speed={1.5} amount={0.04}>
        <mesh position={[0, 2.72, 0]} scale={[0.08, 0.14, 0.08]}>
          <octahedronGeometry args={[1, 0]} />
          <meshStandardMaterial color="#f5d98a" emissive="#fbbf24" emissiveIntensity={1.1} metalness={0.6} roughness={0.08} envMapIntensity={2.8} />
        </mesh>
      </Float>
      <pointLight position={[0, 2.2, 1.6]} color="#fbbf24" intensity={1.2} distance={4.5} />
    </group>
  )
}

/* ---------------------------------------------------------------------------------------------------------- */
/* 3. World Championship MVP Trophy                                                                             */
/* ---------------------------------------------------------------------------------------------------------- */

function MvpModel({ holder }: { holder: string | null }) {
  const custom = useOptionalTexture(TEXTURE_PATHS.mvp)
  const galaxy = useGalaxyTexture()
  const goldNebula = useNebulaTexture(GOLD_NEBULA)
  const cupProfile = useMemo(
    () =>
      [
        [0.0, 0.0],
        [0.44, 0.0],
        [0.48, 0.07],
        [0.26, 0.16],
        [0.17, 0.32],
        [0.23, 0.44],
        [0.19, 0.56],
        [0.36, 0.72],
        [0.64, 0.94],
        [0.85, 1.2],
        [0.9, 1.36],
        [0.92, 1.46],
        [0.86, 1.46],
        [0.82, 1.34],
        [0.76, 1.2],
        [0.56, 0.96],
        [0.3, 0.74],
        [0.15, 0.62],
        [0.0, 0.6],
      ].map(([x, y]) => new THREE.Vector2(x, y)),
    [],
  )

  return (
    <group position={[0, -1.35, 0]}>
      <NebulaBackdrop palette={GOLD_NEBULA} position={[0, 2.0, -0.9]} scale={6} opacity={0.9} />

      {/* Heavy obsidian pedestal with gold inlays */}
      <mesh position={[0, 0.11, 0]}>
        <cylinderGeometry args={[1.05, 1.16, 0.22, 64]} />
        <meshStandardMaterial {...OBSIDIAN} />
      </mesh>
      <mesh position={[0, 0.23, 0]}>
        <torusGeometry args={[1.06, 0.03, 12, 96]} />
        <meshStandardMaterial {...COSMIC_GOLD} />
      </mesh>
      <mesh position={[0, 0.39, 0]}>
        <cylinderGeometry args={[0.82, 0.94, 0.3, 48]} />
        <meshStandardMaterial color="#15102e" metalness={0.72} roughness={0.3} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.55, 0]}>
        <cylinderGeometry args={[0.74, 0.8, 0.06, 48]} />
        <meshStandardMaterial {...COSMIC_GOLD} />
      </mesh>

      <Nameplate position={[0, 0.24, 1.12]} width={1.5} height={0.24} title="WORLD CHAMPIONSHIP MVP" holder={holder} accent="#f5d98a" accentDark="#3b2a08" />
      <CrestMedallion position={[-0.72, 0.4, 0.66]} rotation={[0, -0.75, 0]} accent="#f5d98a" size={0.18} />
      <GalaxyMedallion position={[0.72, 0.4, 0.66]} rotation={[0, 0.75, 0]} size={0.18} />

      {/* 24k cosmic gold cup */}
      <group position={[0, 0.58, 0]}>
        <mesh>
          <latheGeometry args={[cupProfile, 72]} />
          <meshStandardMaterial {...COSMIC_GOLD} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 1.46, 0]}>
          <torusGeometry args={[0.9, 0.045, 16, 96]} />
          <meshStandardMaterial {...POLISHED_GOLD} />
        </mesh>
        <mesh position={[0, 0.62, 0]}>
          <torusGeometry args={[0.18, 0.045, 16, 48]} />
          <meshStandardMaterial {...POLISHED_GOLD} />
        </mesh>
        {/* Handles */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 0.86, 1.14, 0]} rotation={[0, 0, side === 1 ? -Math.PI / 2.25 : Math.PI / 2.25]}>
            <mesh>
              <torusGeometry args={[0.36, 0.05, 16, 40, Math.PI * 1.15]} />
              <meshStandardMaterial {...COSMIC_GOLD} />
            </mesh>
            <mesh position={[0, 0.02, 0]} scale={0.7}>
              <torusGeometry args={[0.36, 0.035, 12, 32, Math.PI * 1.05]} />
              <meshStandardMaterial color="#8b5cf6" metalness={0.8} roughness={0.15} emissive="#7c3aed" emissiveIntensity={0.8} envMapIntensity={2} />
            </mesh>
          </group>
        ))}
        {/* Embossed DG emblem on the bowl */}
        <mesh position={[0, 0.98, 0.72]} rotation={[-0.45, 0, 0]}>
          <circleGeometry args={[0.16, 40]} />
          <meshBasicMaterial map={galaxy} transparent />
        </mesh>
        <mesh position={[0, 0.98, 0.725]} rotation={[-0.45, 0, 0]}>
          <torusGeometry args={[0.165, 0.014, 10, 40]} />
          <meshStandardMaterial {...POLISHED_GOLD} />
        </mesh>

        {/* Orbiting stardust rings wrapped around the cup */}
        <OrbitingHalo radius={1.0} tube={0.018} ringColor="#f5d98a" ringEmissive="#f59e0b" tilt={[0.75, 0, 0.15]} speed={0.4} count={58} particleSize={0.042} gems={6} gemColor="#fde68a" gemSize={0.042} gemShape="diamond" />
        <OrbitingHalo radius={0.78} tube={0.014} ringColor="#c4b5fd" ringEmissive="#7c3aed" tilt={[-0.55, 0.3, -0.3]} speed={-0.32} count={44} particleSize={0.038} gems={4} gemColor="#a78bfa" gemSize={0.036} />

        {/* Glowing galaxy core cradled by the cup */}
        <Float speed={1.6} amount={0.05}>
          <group position={[0, 2.02, 0]}>
            <mesh>
              <sphereGeometry args={[0.3, 48, 36]} />
              <meshStandardMaterial color="#5b21b6" emissive="#8b5cf6" emissiveIntensity={1.35} roughness={0.1} metalness={0.25} envMapIntensity={1.8} />
            </mesh>
            <mesh scale={1.22}>
              <sphereGeometry args={[0.3, 32, 24]} />
              <meshBasicMaterial color="#22d3ee" transparent opacity={0.16} depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <mesh position={[0, 0, 0.285]}>
              <circleGeometry args={[0.22, 40]} />
              <meshBasicMaterial map={galaxy} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
            </mesh>
            <sprite scale={[1.5, 1.5, 1]}>
              <spriteMaterial map={goldNebula} transparent opacity={0.75} depthWrite={false} blending={THREE.AdditiveBlending} />
            </sprite>
            <OrbitingHalo radius={0.5} tube={0.012} ringColor="#fde68a" ringEmissive="#fbbf24" tilt={[1.2, 0.2, 0.2]} speed={0.55} count={36} particleSize={0.036} gems={3} gemColor="#fde68a" gemSize={0.032} gemShape="diamond" />
            <OrbitingHalo radius={0.66} tube={0.01} ringColor="#c4b5fd" ringEmissive="#8b5cf6" tilt={[-0.8, 0.4, 0.55]} speed={-0.45} count={40} particleSize={0.032} gems={4} gemColor="#c4b5fd" gemSize={0.03} />
            <pointLight color="#a78bfa" intensity={2.4} distance={4.2} />
          </group>
        </Float>
      </group>
      <pointLight position={[0, 2.6, 1.8]} color="#fbbf24" intensity={1.4} distance={5} />
      {custom ? (
        <mesh position={[0, 0.25, 1.17]} visible={false}>
          <planeGeometry args={[1.4, 0.3]} />
          <meshStandardMaterial map={custom} />
        </mesh>
      ) : null}
    </group>
  )
}

/* ---------------------------------------------------------------------------------------------------------- */
/* 4. Rookie of the Year Trophy                                                                                 */
/* ---------------------------------------------------------------------------------------------------------- */

function RookieModel({ holder }: { holder: string | null }) {
  const custom = useOptionalTexture(TEXTURE_PATHS.rookie)
  const galaxy = useGalaxyTexture()
  const silverNebula = useNebulaTexture(SILVER_NEBULA)
  return (
    <group position={[0, -1.35, 0]}>
      <NebulaBackdrop palette={SILVER_NEBULA} position={[0, 1.9, -0.9]} scale={5.6} opacity={0.9} />

      {/* Obsidian and brushed-silver stepped base */}
      <mesh position={[0, 0.09, 0]}>
        <cylinderGeometry args={[0.94, 1.02, 0.18, 64]} />
        <meshStandardMaterial {...OBSIDIAN} />
      </mesh>
      <mesh position={[0, 0.19, 0]}>
        <torusGeometry args={[0.94, 0.026, 12, 96]} />
        <meshStandardMaterial {...BRUSHED_SILVER} />
      </mesh>
      <mesh position={[0, 0.33, 0]}>
        <cylinderGeometry args={[0.76, 0.86, 0.26, 48]} />
        <meshStandardMaterial color="#15102e" metalness={0.72} roughness={0.3} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.47, 0]}>
        <cylinderGeometry args={[0.62, 0.7, 0.05, 48]} />
        <meshStandardMaterial {...BRUSHED_SILVER} />
      </mesh>

      <Nameplate position={[0, 0.32, 0.86]} width={1.2} height={0.24} title="ROOKIE OF THE YEAR" holder={holder} accent="#c7d2fe" accentDark="#1e293b" />
      <CrestMedallion position={[-0.66, 0.4, 0.52]} rotation={[0, -0.7, 0]} accent="#c7d2fe" size={0.17} />
      <GalaxyMedallion position={[0.66, 0.4, 0.52]} rotation={[0, 0.7, 0]} size={0.17} />

      {/* Rising nova spire: brushed silver stem, cosmic crystal shards climbing to the stars */}
      <mesh position={[0, 0.68, 0]} rotation={[0, 0.4, 0]}>
        <cylinderGeometry args={[0.3, 0.44, 0.36, 8]} />
        <meshStandardMaterial {...BRUSHED_SILVER} flatShading />
      </mesh>
      <mesh position={[0, 1.18, 0]} rotation={[0, 0.55, 0]}>
        <coneGeometry args={[0.4, 0.9, 6]} />
        <meshStandardMaterial color="#d8deea" metalness={0.96} roughness={0.26} flatShading envMapIntensity={1.6} />
      </mesh>
      <mesh position={[0.04, 1.42, 0]} rotation={[0, 0.2, 0.06]}>
        <coneGeometry args={[0.3, 1.5, 6]} />
        <meshPhysicalMaterial
          color="#c4b5fd"
          metalness={0.25}
          roughness={0.04}
          clearcoat={1}
          clearcoatRoughness={0.06}
          flatShading
          transparent
          opacity={0.72}
          emissive="#7c3aed"
          emissiveIntensity={0.32}
          envMapIntensity={2.6}
        />
      </mesh>
      <mesh position={[-0.02, 1.15, 0]} rotation={[0, 0.9, -0.05]}>
        <coneGeometry args={[0.2, 0.9, 5]} />
        <meshPhysicalMaterial color="#e0f2fe" metalness={0.3} roughness={0.03} clearcoat={1} flatShading transparent opacity={0.55} envMapIntensity={2.8} />
      </mesh>

      {/* Glowing nova core inside the crystal */}
      <Float speed={1.8} amount={0.03}>
        <group position={[0, 1.62, 0]}>
          <mesh>
            <sphereGeometry args={[0.17, 32, 24]} />
            <meshStandardMaterial color="#7c3aed" emissive="#a78bfa" emissiveIntensity={1.7} roughness={0.1} metalness={0.2} />
          </mesh>
          <sprite scale={[1.3, 1.3, 1]}>
            <spriteMaterial map={silverNebula} transparent opacity={0.85} depthWrite={false} blending={THREE.AdditiveBlending} />
          </sprite>
          <pointLight color="#93c5fd" intensity={1.9} distance={3.6} />
        </group>
      </Float>

      {/* DG galaxy emblem set on the silver collar */}
      <group position={[0, 0.82, 0.4]} rotation={[-0.15, 0, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.17, 0.17, 0.05, 36]} />
          <meshStandardMaterial {...BRUSHED_SILVER} />
        </mesh>
        <mesh position={[0, 0, 0.03]}>
          <circleGeometry args={[0.155, 36]} />
          <meshBasicMaterial map={galaxy} transparent />
        </mesh>
      </group>

      {/* Orbiting galaxy rings sweeping the spire */}
      <group position={[0, 1.75, 0]}>
        <OrbitingHalo radius={0.86} tube={0.028} ringColor="#dbeafe" ringEmissive="#6366f1" ringEmissiveIntensity={0.75} tilt={[0.42, 0, 0.22]} speed={0.45} count={54} particleSize={0.045} gems={6} gemColor="#c4b5fd" gemSize={0.045} />
        <OrbitingHalo radius={0.68} tube={0.02} ringColor="#c4b5fd" ringEmissive="#8b5cf6" tilt={[-0.48, 0.3, -0.35]} speed={-0.36} count={44} particleSize={0.038} gems={4} gemColor="#e0f2fe" gemSize={0.036} gemShape="diamond" />
      </group>

      <Float speed={1.4} amount={0.05}>
        <group position={[0, 2.86, 0]}>
          <mesh scale={[0.26, 0.52, 0.26]} rotation={[0, 0.5, 0]}>
            <octahedronGeometry args={[0.7, 0]} />
            <meshPhysicalMaterial color="#eef4ff" metalness={0.35} roughness={0.03} clearcoat={1} flatShading envMapIntensity={2.8} emissive="#c4b5fd" emissiveIntensity={0.25} />
          </mesh>
          <mesh scale={[0.52, 0.26, 0.26]} rotation={[0, 0.5, 0]}>
            <octahedronGeometry args={[0.7, 0]} />
            <meshPhysicalMaterial color="#eef4ff" metalness={0.35} roughness={0.03} clearcoat={1} flatShading envMapIntensity={2.8} emissive="#c4b5fd" emissiveIntensity={0.25} />
          </mesh>
          <OrbitingHalo radius={0.4} tube={0.012} ringColor="#c7d2fe" ringEmissive="#818cf8" tilt={[0.5, 0, 0.3]} speed={0.7} count={28} particleSize={0.032} />
          <pointLight color="#93c5fd" intensity={1.4} distance={3} />
        </group>
      </Float>
      {custom ? (
        <mesh position={[0, 0.32, 0.91]} visible={false}>
          <planeGeometry args={[1.2, 0.24]} />
          <meshStandardMaterial map={custom} />
        </mesh>
      ) : null}
    </group>
  )
}

function Model({ kind, holder }: { kind: TrophyKind; holder: string | null }) {
  if (kind === 'silver' || kind === 'gold') return <PlaqueModel tier={kind} holder={holder} />
  if (kind === 'ring') return <RingModel holder={holder} />
  if (kind === 'mvp') return <MvpModel holder={holder} />
  return <RookieModel holder={holder} />
}

const CAMERA: Record<TrophyKind, [number, number, number]> = {
  silver: [0, 0.6, 6.4],
  gold: [0, 0.6, 6.4],
  ring: [0, 0.6, 6.2],
  mvp: [0, 0.8, 6.6],
  rookie: [0, 0.8, 6.6],
}

const REDUCE_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribeReduceMotion(onChange: () => void) {
  const query = window.matchMedia(REDUCE_MOTION_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function getReduceMotion() {
  return window.matchMedia(REDUCE_MOTION_QUERY).matches
}

export function TrophyCanvas({ kind, holder, active }: { kind: TrophyKind; holder: string | null; active: boolean }) {
  const [idle, setIdle] = useState(true)
  const resume = useRef<ReturnType<typeof setTimeout> | null>(null)
  const reduceMotion = useSyncExternalStore(subscribeReduceMotion, getReduceMotion, () => false)

  useEffect(() => {
    return () => {
      if (resume.current) clearTimeout(resume.current)
    }
  }, [])

  return (
    <Canvas
      frameloop={active ? 'always' : 'never'}
      dpr={[1, 2]}
      camera={{ position: CAMERA[kind], fov: 38 }}
      gl={{ antialias: true, alpha: true }}
      style={{ touchAction: 'none' }}
    >
      <ambientLight intensity={0.32} />
      <hemisphereLight args={['#a78bfa', '#05040f', 0.35]} />
      <spotLight position={[4, 6, 5]} angle={0.5} penumbra={0.8} intensity={95} color="#ffffff" />
      <spotLight position={[-5, 3, 3]} angle={0.6} penumbra={1} intensity={48} color="#a78bfa" />
      <Suspense fallback={null}>
        <Environment resolution={256} frames={1}>
          <Lightformer form="rect" intensity={5} position={[0, 5, -4]} scale={[12, 6, 1]} />
          <Lightformer form="rect" intensity={3} color="#8b5cf6" position={[-5, 1, 2]} rotation-y={Math.PI / 2} scale={[8, 6, 1]} />
          <Lightformer form="rect" intensity={3} color="#38bdf8" position={[5, 1, 2]} rotation-y={-Math.PI / 2} scale={[8, 6, 1]} />
          <Lightformer form="ring" intensity={2.5} position={[0, -2, 4]} scale={4} />
        </Environment>
        <Model kind={kind} holder={holder} />
      </Suspense>
      <OrbitControls
        makeDefault
        enableRotate
        enablePan={false}
        enableZoom
        enableDamping
        dampingFactor={0.08}
        minDistance={3.4}
        maxDistance={9}
        maxPolarAngle={Math.PI * 0.62}
        minPolarAngle={Math.PI * 0.28}
        autoRotate={idle && !reduceMotion}
        autoRotateSpeed={1.2}
        touches={{ ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN }}
        onStart={() => {
          if (resume.current) clearTimeout(resume.current)
          setIdle(false)
        }}
        onEnd={() => {
          resume.current = setTimeout(() => setIdle(true), 2500)
        }}
      />
    </Canvas>
  )
}
