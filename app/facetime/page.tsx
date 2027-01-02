import { redirect } from 'next/navigation'

// FaceTime now lives in The Orbit; this keeps old bookmarks and notification links working.
export default function FaceTimePage() {
  redirect('/orbit?tab=calls')
}
