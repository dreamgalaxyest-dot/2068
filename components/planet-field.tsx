import Image from 'next/image'
import type { CSSProperties } from 'react'

type Layer = {
  src: string
  width: number
  height: number
  className: string
  depthX: number
  depthY: number
  scroll: number
  opacity: number
  drift?: string
}

const LAYERS: Layer[] = [
  {
    src: '/space/nebula.webp',
    width: 1493,
    height: 640,
    className: 'inset-[-6%]',
    depthX: 14,
    depthY: 10,
    scroll: 0.03,
    opacity: 0.32,
  },
  {
    src: '/space/earth.webp',
    width: 1024,
    height: 1024,
    className: 'bottom-[-34%] left-[-24%] w-[min(95vw,960px)]',
    depthX: 30,
    depthY: 20,
    scroll: 0.07,
    opacity: 0.8,
    drift: '38s',
  },
  {
    src: '/space/saturn.webp',
    width: 1344,
    height: 756,
    className: 'top-[4%] right-[-14%] w-[min(54vw,620px)]',
    depthX: 56,
    depthY: 36,
    scroll: 0.16,
    opacity: 0.85,
    drift: '26s',
  },
  {
    src: '/space/moon.webp',
    width: 1024,
    height: 1024,
    className: 'top-[46%] right-[10%] w-[min(14vw,150px)]',
    depthX: 84,
    depthY: 52,
    scroll: 0.28,
    opacity: 0.75,
    drift: '20s',
  },
]

export function PlanetField() {
  return (
    <>
      {LAYERS.map((layer) => (
        <div
          key={layer.src}
          className={`parallax absolute mix-blend-screen ${layer.className}`}
          style={
            {
              '--depth-x': layer.depthX,
              '--depth-y': layer.depthY,
              '--scroll': layer.scroll,
              opacity: layer.opacity,
            } as CSSProperties
          }
        >
          <div className={layer.drift ? 'planet-drift' : undefined} style={layer.drift ? ({ '--drift': layer.drift } as CSSProperties) : undefined}>
            <Image
              src={layer.src}
              alt=""
              width={layer.width}
              height={layer.height}
              sizes="(min-width: 1024px) 50vw, 90vw"
              priority={layer.src.endsWith('nebula.png')}
              className="h-auto w-full select-none"
              draggable={false}
            />
          </div>
        </div>
      ))}
    </>
  )
}
