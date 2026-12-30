/**
 * One screen-share engine for every DreamGalaxyEst call and match room.
 *
 * It wraps the browser Screen Capture API (getDisplayMedia) with capability checks, clear error text and
 * cleanup-friendly results. Desktop browsers support it. Android Chrome supports it on newer versions.
 * iPhone and iPad browsers do not expose getDisplayMedia at all: real iOS screen broadcast needs a native
 * app with a Broadcast Upload Extension (ReplayKit), which this web app does not ship.
 */

export type ScreenShareSupport = { supported: boolean; reason: string | null }

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
}

/** True when this browser can capture its own screen. Never throws and is safe during server rendering. */
export function screenShareSupport(): ScreenShareSupport {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, reason: 'Screen sharing can only start in a browser.' }
  }
  const media = navigator.mediaDevices
  if (!media || typeof media.getDisplayMedia !== 'function') {
    return {
      supported: false,
      reason: isIos()
        ? 'iPhone and iPad browsers cannot capture the screen. A native iOS app with a screen-broadcast extension is required.'
        : 'This browser cannot capture the screen. Use a desktop browser or a device that supports screen capture.',
    }
  }
  if (typeof window.isSecureContext === 'boolean' && !window.isSecureContext) {
    return { supported: false, reason: 'Screen sharing needs a secure HTTPS connection.' }
  }
  return { supported: true, reason: null }
}

export type ScreenCaptureResult = {
  stream: MediaStream | null
  /** User-facing message when the capture did not start. Null on success and on a plain cancel. */
  error: string | null
  unsupported: boolean
  cancelled: boolean
}

export type ScreenCaptureOptions = {
  width?: number
  height?: number
  frameRate?: number
}

function captureFailure(error: unknown): ScreenCaptureResult {
  const name = error instanceof Error || error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'AbortError') {
    return { stream: null, error: null, unsupported: false, cancelled: true }
  }
  if (name === 'NotSupportedError' || name === 'TypeError') {
    return { stream: null, error: 'This device does not support screen capture.', unsupported: true, cancelled: false }
  }
  if (name === 'SecurityError') {
    return { stream: null, error: 'Screen sharing needs a secure HTTPS connection.', unsupported: true, cancelled: false }
  }
  return {
    stream: null,
    error: 'Could not start screen sharing. Check the screen-recording permission and try again.',
    unsupported: false,
    cancelled: false,
  }
}

/**
 * Opens the browser screen picker and returns the captured screen stream. Tab or window audio is included
 * when the browser offers it; on phones only the screen video is captured.
 */
export async function captureScreenShare(options: ScreenCaptureOptions = {}): Promise<ScreenCaptureResult> {
  const support = screenShareSupport()
  if (!support.supported) {
    return { stream: null, error: support.reason, unsupported: true, cancelled: false }
  }
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: options.frameRate ?? 30 },
        width: { ideal: options.width ?? 1920 },
        height: { ideal: options.height ?? 1080 },
      },
      audio: true,
    })
    const videoTrack = stream.getVideoTracks()[0]
    if (!videoTrack) {
      stream.getTracks().forEach((t) => t.stop())
      return { stream: null, error: 'No screen track was captured.', unsupported: false, cancelled: false }
    }
    videoTrack.contentHint = 'motion'
    return { stream, error: null, unsupported: false, cancelled: false }
  } catch (error) {
    return captureFailure(error)
  }
}

/** Stops every track on a captured stream. Safe to call with null. */
export function stopMediaStream(stream: MediaStream | null | undefined) {
  stream?.getTracks().forEach((track) => {
    try {
      track.stop()
    } catch {
      // The track may already be ended.
    }
  })
}
