'use client'

import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import { Canvas, useFrame } from '@react-three/fiber'
import { Environment, Lightformer, OrbitControls, Text } from '@react-three/drei'

export type TrophyKind = 'silver' | 'gold' | 'ring' | 'mvp' | 'rookie'

const TEXTURE_PATHS = {
  silver: '/textures/silver-nova-face.png',
  gold: '/textures/supernova-gold-face.png',
  mvp: '/textures/mvp-base-plate.png',
  rookie: '/textures/rookie-base-plate.png',
} as const

/** Loads a texture from /public/textures. A missing file resolves to null so callers can use a procedural fallback. */
function useOptionalTexture(url: string): THREE.Texture | null {
  const [texture, setTexture] = useState<THREE.Texture | null>(null)
  useEffect(() => {
    let cancelled = false
    new THREE.TextureLoader().load(
      url,
      (loaded) => {
        if (cancelled) return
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

function drawGalaxy(ctx: CanvasRenderingContext2D, cx: number, cy: number, radius: number, hue: [string, string]) {
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
  glow.addColorStop(0, hue[0])
  glow.addColorStop(0.35, hue[1])
  glow.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.fill()
  for (let arm = 0; arm < 2; arm++) {
    for (let i = 0; i < 520; i++) {
      const t = i / 520
      const angle = t * Math.PI * 3.6 + arm * Math.PI
      const r = t * radius * 0.92
      const jitter = (Math.sin(i * 12.9898 + arm) * 43758.5453) % 1
      const x = cx + Math.cos(angle) * r + jitter * radius * 0.06
      const y = cy + Math.sin(angle) * r * 0.55 + jitter * radius * 0.04
      ctx.fillStyle = `rgba(255,255,255,${0.15 + (1 - t) * 0.55})`
      ctx.beginPath()
      ctx.arc(x, y, 0.8 + (1 - t) * 1.6, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function useGalaxyTexture(): THREE.CanvasTexture {
  return useMemo(
    () =>
      canvasTexture(256, 256, (ctx) => {
        ctx.clearRect(0, 0, 256, 256)
        drawGalaxy(ctx, 128, 128, 120, ['rgba(255,255,255,0.95)', 'rgba(96,165,250,0.55)'])
      }),
    [],
  )
}

function useCrestFallback(tier: 'silver' | 'gold'): THREE.CanvasTexture {
  return useMemo(
    () =>
      canvasTexture(512, 704, (ctx) => {
        const gold = tier === 'gold'
        const base = ctx.createLinearGradient(0, 0, 512, 704)
        base.addColorStop(0, gold ? '#fff0b8' : '#f4f7ff')
        base.addColorStop(0.5, gold ? '#c99a2e' : '#9aa6bd')
        base.addColorStop(1, gold ? '#ffe9a0' : '#e6ebf5')
        ctx.fillStyle = base
        ctx.fillRect(0, 0, 512, 704)
        ctx.strokeStyle = gold ? '#7a5a12' : '#4b566e'
        ctx.lineWidth = 10
        ctx.strokeRect(34, 34, 444, 636)
        ctx.lineWidth = 3
        ctx.strokeRect(54, 54, 404, 596)
        ctx.save()
        ctx.beginPath()
        ctx.arc(256, 270, 150, 0, Math.PI * 2)
        ctx.clip()
        ctx.fillStyle = '#070a1c'
        ctx.fillRect(100, 110, 312, 320)
        drawGalaxy(ctx, 256, 270, 150, ['rgba(167,139,250,0.95)', 'rgba(76,29,149,0.6)'])
        ctx.restore()
        ctx.strokeStyle = gold ? '#7a5a12' : '#4b566e'
        ctx.lineWidth = 12
        ctx.beginPath()
        ctx.arc(256, 270, 152, 0, Math.PI * 2)
        ctx.stroke()
        ctx.fillStyle = '#ffffff'
        ctx.font = '700 120px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.shadowColor = 'rgba(0,0,0,0.6)'
        ctx.shadowBlur = 14
        ctx.fillText('BR', 256, 272)
        ctx.shadowBlur = 0
        ctx.fillStyle = gold ? '#4a3408' : '#2a3347'
        ctx.font = '700 34px sans-serif'
        ctx.fillText('BRAGGING RIGHTS', 256, 482)
        ctx.font = '600 24px sans-serif'
        ctx.fillText('DREAM GALAXY EST', 256, 528)
        ctx.fillText(gold ? 'SUPERNOVA GOLD' : 'SILVER NOVA', 256, 590)
      }),
    [tier],
  )
}

function usePlateFallback(label: string): THREE.CanvasTexture {
  return useMemo(
    () =>
      canvasTexture(768, 160, (ctx) => {
        const bg = ctx.createLinearGradient(0, 0, 768, 160)
        bg.addColorStop(0, '#0c1024')
        bg.addColorStop(1, '#1b1240')
        ctx.fillStyle = bg
        ctx.fillRect(0, 0, 768, 160)
        ctx.strokeStyle = '#e8c15a'
        ctx.lineWidth = 6
        ctx.strokeRect(10, 10, 748, 140)
        ctx.fillStyle = '#f5d98a'
        ctx.font = '700 46px sans-serif'
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, 384, 80)
      }),
    [label],
  )
}

function holderLine(holder: string | null): string {
  return `CURRENT HOLDER: ${holder ?? 'UNCLAIMED'}`
}

function Float({ children, speed = 1, amount = 0.05 }: { children: React.ReactNode; speed?: number; amount?: number }) {
  const ref = useRef<THREE.Group>(null)
  useFrame(({ clock }) => {
    if (ref.current) ref.current.position.y = Math.sin(clock.elapsedTime * speed) * amount
  })
  return <group ref={ref}>{children}</group>
}

function PlaqueModel({ tier }: { tier: 'silver' | 'gold' }) {
  const custom = useOptionalTexture(TEXTURE_PATHS[tier === 'gold' ? 'gold' : 'silver'])
  const fallback = useCrestFallback(tier)
  const face = custom ?? fallback
  const gold = tier === 'gold'
  const metal = gold ? '#e2b53c' : '#c9d1e0'
  const wins = gold ? '500' : '300'
  return (
    <group position={[0, -1.1, 0]}>
      <mesh position={[0, 0.2, 0]}>
        <boxGeometry args={[3.2, 0.4, 1.7]} />
        <meshStandardMaterial color="#0a1233" roughness={0.95} metalness={0} />
      </mesh>
      <mesh position={[0, 0.42, 0]}>
        <boxGeometry args={[2.8, 0.06, 1.3]} />
        <meshStandardMaterial color="#121c4d" roughness={1} />
      </mesh>
      <group position={[0, 0.5, -0.88]} rotation={[-1.9, 0, 0]}>
        <mesh position={[0, 0.85, 0]}>
          <boxGeometry args={[3.2, 1.7, 0.08]} />
          <meshStandardMaterial color="#0a1233" roughness={0.95} />
        </mesh>
      </group>
      <group position={[0, 1.78, 0.05]}>
        <mesh castShadow>
          <boxGeometry args={[1.9, 2.5, 0.14]} />
          <meshStandardMaterial color={metal} metalness={gold ? 0.9 : 0.85} roughness={gold ? 0.2 : 0.22} envMapIntensity={1.4} />
        </mesh>
        <mesh position={[0, 0.12, 0.075]}>
          <planeGeometry args={[1.66, 2.06]} />
          <meshStandardMaterial map={face} metalness={gold ? 0.9 : 0.85} roughness={gold ? 0.2 : 0.22} envMapIntensity={1.6} />
        </mesh>
        <mesh position={[0, 0.5, 0.09]}>
          <torusGeometry args={[0.52, 0.035, 16, 64]} />
          <meshStandardMaterial color={metal} metalness={1} roughness={0.15} envMapIntensity={1.8} />
        </mesh>
        <Text position={[0, -1.02, 0.085]} fontSize={0.085} color={gold ? '#3d2a05' : '#1f2638'} anchorX="center" anchorY="middle" maxWidth={1.6} textAlign="center">
          {`${wins} VERIFIED MATCH WINS`}
        </Text>
      </group>
    </group>
  )
}

function RingModel({ holder }: { holder: string | null }) {
  const galaxy = useGalaxyTexture()
  const diamonds = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2
        return [Math.cos(angle) * 0.68, Math.sin(angle) * 0.68, 0] as [number, number, number]
      }),
    [],
  )
  const halo = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const angle = (i / 12) * Math.PI * 2
        return [Math.cos(angle) * 0.33, Math.sin(angle) * 0.33, 0.02] as [number, number, number]
      }),
    [],
  )
  return (
    <group position={[0, -1.05, 0]}>
      <mesh position={[0, 0.1, 0]}>
        <cylinderGeometry args={[1.35, 1.5, 0.2, 64]} />
        <meshStandardMaterial color="#0d1230" metalness={0.6} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.5, 0]}>
        <cylinderGeometry args={[0.55, 0.7, 0.6, 48]} />
        <meshStandardMaterial color="#1a1450" roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.2, 1.05]}>
        <boxGeometry args={[2.5, 0.3, 0.5]} />
        <meshStandardMaterial color="#14182e" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.2, 1.31]}>
        <planeGeometry args={[2.4, 0.22]} />
        <meshStandardMaterial color="#0a0d20" metalness={0.5} roughness={0.4} />
      </mesh>
      <Text position={[0, 0.2, 1.315]} fontSize={0.085} color="#f5d98a" anchorX="center" anchorY="middle" maxWidth={2.3}>
        {holderLine(holder)}
      </Text>
      <Float speed={1.2} amount={0.04}>
        <group position={[0, 1.55, 0]} rotation={[0.18, 0, 0]}>
          <mesh>
            <torusGeometry args={[0.55, 0.12, 24, 96]} />
            <meshStandardMaterial color="#e6b93f" metalness={1} roughness={0.14} envMapIntensity={1.8} />
          </mesh>
          <mesh scale={[1, 1, 0.55]}>
            <torusGeometry args={[0.55, 0.075, 16, 96]} />
            <meshStandardMaterial color="#f1f4fb" metalness={1} roughness={0.08} envMapIntensity={2.2} />
          </mesh>
          {diamonds.map((position, i) => (
            <mesh key={i} position={position} scale={[1, 1, 0.9]} rotation={[0, 0, (i / 28) * Math.PI * 2]}>
              <octahedronGeometry args={[0.045, 0]} />
              <meshStandardMaterial color="#ffffff" metalness={0.2} roughness={0} emissive="#cfe6ff" emissiveIntensity={0.5} envMapIntensity={3} />
            </mesh>
          ))}
          <group position={[0, 0.78, 0]}>
            <mesh>
              <cylinderGeometry args={[0.42, 0.3, 0.14, 48]} />
              <meshStandardMaterial color="#e6b93f" metalness={1} roughness={0.14} envMapIntensity={1.8} />
            </mesh>
            <mesh position={[0, 0.2, 0]} scale={[1, 0.62, 1]}>
              <sphereGeometry args={[0.3, 48, 32]} />
              <meshPhysicalMaterial color="#1d4ed8" emissive="#2563eb" emissiveIntensity={0.55} metalness={0.1} roughness={0.05} clearcoat={1} transmission={0} />
            </mesh>
            <mesh position={[0, 0.27, 0.19]}>
              <circleGeometry args={[0.2, 48]} />
              <meshBasicMaterial map={galaxy} transparent depthWrite={false} />
            </mesh>
            {halo.map((position, i) => (
              <mesh key={i} position={[position[0], position[1] * 0.62 + 0.2, position[2]]}>
                <octahedronGeometry args={[0.034, 0]} />
                <meshStandardMaterial color="#ffffff" roughness={0} emissive="#cfe6ff" emissiveIntensity={0.5} envMapIntensity={3} />
              </mesh>
            ))}
          </group>
          <pointLight position={[0, 1, 0.8]} color="#60a5fa" intensity={1.6} distance={3} />
        </group>
      </Float>
    </group>
  )
}

function MvpModel({ holder }: { holder: string | null }) {
  const custom = useOptionalTexture(TEXTURE_PATHS.mvp)
  const fallback = usePlateFallback('WORLD CHAMPIONSHIP MVP')
  const plate = custom ?? fallback
  const cup = useMemo(() => {
    const points = [
      [0.0, 0.0],
      [0.5, 0.0],
      [0.5, 0.1],
      [0.22, 0.2],
      [0.14, 0.55],
      [0.2, 0.82],
      [0.6, 1.2],
      [0.86, 1.95],
      [0.8, 1.97],
      [0.55, 1.3],
      [0.0, 1.0],
    ].map(([x, y]) => new THREE.Vector2(x, y))
    return points
  }, [])
  return (
    <group position={[0, -1.35, 0]}>
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[2, 0.9, 1.3]} />
        <meshStandardMaterial color="#0c1128" metalness={0.65} roughness={0.3} envMapIntensity={1.2} />
      </mesh>
      <mesh position={[0, 0.58, 0.656]}>
        <planeGeometry args={[1.7, 0.36]} />
        <meshStandardMaterial map={plate} metalness={0.4} roughness={0.35} />
      </mesh>
      <Text position={[0, 0.24, 0.658]} fontSize={0.075} color="#f5d98a" anchorX="center" anchorY="middle" maxWidth={1.8}>
        {holderLine(holder)}
      </Text>
      <group position={[0, 0.9, 0]}>
        <mesh>
          <latheGeometry args={[cup, 64]} />
          <meshStandardMaterial color="#f0c24b" metalness={1} roughness={0.12} side={THREE.DoubleSide} envMapIntensity={1.9} />
        </mesh>
        <mesh position={[0, 0.9, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.2, 0.05, 16, 48]} />
          <meshStandardMaterial color="#e8ecf5" metalness={1} roughness={0.08} envMapIntensity={2.2} />
        </mesh>
        <mesh position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.6, 0.62, 0.16, 48]} />
          <meshStandardMaterial color="#e8ecf5" metalness={1} roughness={0.08} envMapIntensity={2.2} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.74, 1.35, 0]} rotation={[0, 0, side === 1 ? -Math.PI / 2 : Math.PI / 2]}>
            <torusGeometry args={[0.3, 0.045, 16, 32, Math.PI]} />
            <meshStandardMaterial color="#f0c24b" metalness={1} roughness={0.12} envMapIntensity={1.9} />
          </mesh>
        ))}
        <Float speed={1.6} amount={0.05}>
          <mesh position={[0, 1.95, 0]}>
            <sphereGeometry args={[0.36, 48, 32]} />
            <meshStandardMaterial color="#7c3aed" emissive="#8b5cf6" emissiveIntensity={1.1} roughness={0.1} metalness={0.2} />
          </mesh>
          <mesh position={[0, 1.95, 0]} scale={1.18}>
            <sphereGeometry args={[0.36, 32, 24]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.16} depthWrite={false} />
          </mesh>
          <pointLight position={[0, 1.95, 0]} color="#a78bfa" intensity={2.2} distance={4} />
        </Float>
      </group>
    </group>
  )
}

function RookieModel({ holder }: { holder: string | null }) {
  const custom = useOptionalTexture(TEXTURE_PATHS.rookie)
  const fallback = usePlateFallback('ROOKIE OF THE YEAR')
  const plate = custom ?? fallback
  const galaxy = useGalaxyTexture()
  return (
    <group position={[0, -1.35, 0]}>
      <mesh position={[0, 0.3, 0]}>
        <boxGeometry args={[1.8, 0.6, 1.2]} />
        <meshStandardMaterial color="#c4ccdb" metalness={0.9} roughness={0.38} envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.38, 0.606]}>
        <planeGeometry args={[1.55, 0.32]} />
        <meshStandardMaterial map={plate} metalness={0.4} roughness={0.35} />
      </mesh>
      <Text position={[0, 0.13, 0.608]} fontSize={0.07} color="#1a2036" anchorX="center" anchorY="middle" maxWidth={1.6}>
        {holderLine(holder)}
      </Text>
      <mesh position={[0, 0.85, 0]}>
        <cylinderGeometry args={[0.42, 0.52, 0.5, 6]} />
        <meshStandardMaterial color="#d3d9e6" metalness={0.95} roughness={0.34} flatShading envMapIntensity={1.4} />
      </mesh>
      <mesh position={[0, 0.88, 0.48]}>
        <circleGeometry args={[0.16, 40]} />
        <meshBasicMaterial map={galaxy} transparent depthWrite={false} />
      </mesh>
      <mesh position={[0, 1.6, 0]}>
        <coneGeometry args={[0.36, 1.2, 6]} />
        <meshPhysicalMaterial color="#cfe3ff" metalness={0.2} roughness={0.04} clearcoat={1} flatShading transparent opacity={0.82} envMapIntensity={2.4} />
      </mesh>
      <mesh position={[0, 1.3, 0]}>
        <cylinderGeometry args={[0.2, 0.34, 0.5, 6]} />
        <meshStandardMaterial color="#e1e6f0" metalness={0.95} roughness={0.3} flatShading envMapIntensity={1.4} />
      </mesh>
      <Float speed={1.4} amount={0.05}>
        <group position={[0, 2.5, 0]}>
          <mesh scale={[0.36, 0.7, 0.36]}>
            <octahedronGeometry args={[0.7, 0]} />
            <meshPhysicalMaterial color="#e8f1ff" metalness={0.3} roughness={0.03} clearcoat={1} flatShading envMapIntensity={2.6} />
          </mesh>
          <mesh scale={[0.7, 0.36, 0.36]}>
            <octahedronGeometry args={[0.7, 0]} />
            <meshPhysicalMaterial color="#e8f1ff" metalness={0.3} roughness={0.03} clearcoat={1} flatShading envMapIntensity={2.6} />
          </mesh>
          <pointLight color="#93c5fd" intensity={1.4} distance={3} />
        </group>
      </Float>
    </group>
  )
}

function Model({ kind, holder }: { kind: TrophyKind; holder: string | null }) {
  if (kind === 'silver' || kind === 'gold') return <PlaqueModel tier={kind} />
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

export function TrophyCanvas({ kind, holder, active }: { kind: TrophyKind; holder: string | null; active: boolean }) {
  const [idle, setIdle] = useState(true)
  const resume = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [reduceMotion, setReduceMotion] = useState(false)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    setReduceMotion(query.matches)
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
      <ambientLight intensity={0.35} />
      <spotLight position={[4, 6, 5]} angle={0.5} penumbra={0.8} intensity={90} color="#ffffff" />
      <spotLight position={[-5, 3, 3]} angle={0.6} penumbra={1} intensity={45} color="#a78bfa" />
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
