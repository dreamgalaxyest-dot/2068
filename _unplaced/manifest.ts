import type { MetadataRoute } from 'next'

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'Dream Galaxy EST',
    short_name: 'DG',
    description: 'Enter the universe of DreamGalaxyEst',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone'],
    orientation: 'any',
    background_color: '#09090b',
    theme_color: '#09090b',
    categories: ['games', 'entertainment', 'social'],
    icons: [
      { src: '/pwa-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/pwa-icon/192?purpose=maskable', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
      { src: '/pwa-icon/512?purpose=maskable', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [
      { name: 'Go Live Studio', url: '/go-live', icons: [{ src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }] },
      { name: 'Matchmaking', url: '/matchmaking', icons: [{ src: '/pwa-icon/192', sizes: '192x192', type: 'image/png' }] },
    ],
  }
}
