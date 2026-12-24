import { isEmailConfigured } from '@/lib/email'
import { getStaffRoles } from '@/lib/roles'
import { errorResponse, getSessionUser, isAdminEmail } from '@/lib/session'

export const dynamic = 'force-dynamic'

/** Tells the admin sign-in form why a signed-in account can or cannot open the control room. */
export async function GET() {
  try {
    const user = await getSessionUser()
    if (!user) return Response.json({ signedIn: false })
    const roles = await getStaffRoles(user)
    return Response.json({
      signedIn: true,
      roles,
      emailVerified: user.emailVerified,
      listedAdmin: isAdminEmail(user.email),
      emailConfigured: isEmailConfigured(),
    })
  } catch (error) {
    return errorResponse(error)
  }
}
