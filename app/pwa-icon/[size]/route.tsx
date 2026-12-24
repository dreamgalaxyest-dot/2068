import { ImageResponse } from 'next/og'

const SIZES = new Set([180, 192, 512])
const BACKGROUND = '#09090b'

/**
 * Renders the circular DG galaxy logo on a solid #09090b square. The background is opaque so iOS does not
 * paint white/black edges around transparency, and the `maskable` variant keeps the circle inside the
 * central safe zone so Android adaptive icons never crop it.
 */
export async function GET(request: Request, { params }: { params: Promise<{ size: string }> }) {
  const { size: rawSize } = await params
  const size = Number(rawSize)
  if (!SIZES.has(size)) return new Response('Not found', { status: 404 })

  const maskable = new URL(request.url).searchParams.get('purpose') === 'maskable'
  const diameter = Math.round(size * (maskable ? 0.62 : 0.88))

  const logo = await fetch(new URL('/images/dg-logo.jpg', request.url))
    .then(async (res) => (res.ok ? `data:image/jpeg;base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}` : null))
    .catch(() => null)

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: BACKGROUND }}>
        <div
          style={{
            width: diameter,
            height: diameter,
            borderRadius: '50%',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'radial-gradient(circle at 50% 40%, #4c1d95, #0b0d1e)',
            border: `${Math.max(2, Math.round(size / 96))}px solid rgba(167, 139, 250, 0.8)`,
          }}
        >
          {logo ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logo} alt="" width={diameter} height={diameter} style={{ width: diameter, height: diameter, objectFit: 'cover' }} />
          ) : (
            <span style={{ color: 'white', fontSize: diameter * 0.42, fontWeight: 800 }}>DG</span>
          )}
        </div>
      </div>
    ),
    { width: size, height: size, headers: { 'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800' } },
  )
}
