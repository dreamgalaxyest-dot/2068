export const dynamic = 'force-static'

/**
 * Google Digital Asset Links for a future Trusted Web Activity wrapper. Set ANDROID_PACKAGE_NAME and
 * ANDROID_SHA256_CERT_FINGERPRINTS (comma-separated) once the signed Android package exists; until then the
 * file is valid JSON with no statements, so verification simply does not match anything.
 */
export function GET() {
  const packageName = process.env.ANDROID_PACKAGE_NAME?.trim()
  const fingerprints = (process.env.ANDROID_SHA256_CERT_FINGERPRINTS ?? '')
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)

  const statements =
    packageName && fingerprints.length > 0
      ? [
          {
            relation: ['delegate_permission/common.handle_all_urls'],
            target: { namespace: 'android_app', package_name: packageName, sha256_cert_fingerprints: fingerprints },
          },
        ]
      : []

  return new Response(JSON.stringify(statements, null, 2), {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' },
  })
}
