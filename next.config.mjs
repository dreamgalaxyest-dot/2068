/** @type {import('next').NextConfig} */
const nextConfig = {
  images: {
    unoptimized: true,
  },
  async redirects() {
    return [
      // Older notifications and emails link to the lobby under /matchmaking; the page lives at /lobby/[id].
      { source: '/matchmaking/lobby/:id', destination: '/lobby/:id', permanent: false },
    ]
  },
  async rewrites() {
    return [
      // Providers are configured with https://dreamgalaxyest.com/webhooks; the handler lives under /api.
      { source: '/webhooks', destination: '/api/webhooks' },
    ]
  },
  async headers() {
    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Content-Type', value: 'application/javascript; charset=utf-8' },
          { key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
      {
        source: '/.well-known/assetlinks.json',
        headers: [{ key: 'Content-Type', value: 'application/json' }],
      },
    ]
  },
}

export default nextConfig
