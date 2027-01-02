import { redirect } from 'next/navigation'

/** Friend FaceTime now lives inside The Orbit. Keep this route as a permanent redirect for old links. */
export default function FaceTimeRedirect() {
  redirect('/orbit?calls=1')
}
