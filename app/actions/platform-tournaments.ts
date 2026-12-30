'use server'

import { revalidatePath } from 'next/cache'
import { requireAccess } from '@/lib/access'
import {
  cancelPlatformEvent,
  createPlatformEvent,
  joinPlatformEvent,
  leavePlatformEvent,
  startPlatformEventAsAdmin,
  voteForGame,
} from '@/lib/platform-tournaments'
import { HttpError, requireUser } from '@/lib/session'

export type PlatformActionState = { error?: string; ok?: boolean; message?: string }

function fail(error: unknown): PlatformActionState {
  if (error instanceof HttpError) return { error: error.message }
  console.error('[platform-tournaments] unexpected failure', error)
  return { error: 'Something went wrong. Please try again.' }
}

const field = (data: FormData, key: string) => {
  const value = data.get(key)
  return typeof value === 'string' ? value : ''
}

function refresh() {
  revalidatePath('/tournaments')
  revalidatePath('/admin/tournaments')
  revalidatePath('/')
}

export async function createPlatformTournamentAction(
  _prev: PlatformActionState,
  formData: FormData,
): Promise<PlatformActionState> {
  try {
    const user = await requireUser()
    await createPlatformEvent(user, {
      name: field(formData, 'name'),
      game: field(formData, 'game'),
      gameOptions: field(formData, 'gameOptions'),
      format: field(formData, 'format'),
      maxPlayers: field(formData, 'maxPlayers'),
      prize: field(formData, 'prize'),
      startsAt: field(formData, 'startsAt'),
    })
    refresh()
    return { ok: true, message: 'Tournament created. Players can register now.' }
  } catch (error) {
    return fail(error)
  }
}

export async function startPlatformTournamentAction(eventId: string): Promise<PlatformActionState> {
  try {
    const user = await requireUser()
    await startPlatformEventAsAdmin(user, eventId)
    refresh()
    return { ok: true, message: 'Tournament is live.' }
  } catch (error) {
    return fail(error)
  }
}

export async function cancelPlatformTournamentAction(eventId: string): Promise<PlatformActionState> {
  try {
    const user = await requireUser()
    await cancelPlatformEvent(user, eventId)
    refresh()
    return { ok: true, message: 'Tournament cancelled.' }
  } catch (error) {
    return fail(error)
  }
}

export async function joinPlatformTournamentAction(
  eventId: string,
  _prev: PlatformActionState,
  formData: FormData,
): Promise<PlatformActionState> {
  try {
    const user = await requireAccess()
    const { started } = await joinPlatformEvent(user, eventId, field(formData, 'teamName'))
    refresh()
    return {
      ok: true,
      message: started ? 'You are in and the bracket is live.' : 'You are registered. The bracket builds when every slot is filled.',
    }
  } catch (error) {
    return fail(error)
  }
}

export async function voteForGameAction(eventId: string, game: string): Promise<PlatformActionState> {
  try {
    const user = await requireUser()
    await voteForGame(user, eventId, typeof game === 'string' ? game : '')
    refresh()
    return { ok: true, message: `Your vote for ${game} is in.` }
  } catch (error) {
    return fail(error)
  }
}

export async function leavePlatformTournamentAction(eventId: string): Promise<PlatformActionState> {
  try {
    const user = await requireUser()
    await leavePlatformEvent(user, eventId)
    refresh()
    return { ok: true, message: 'You left the tournament.' }
  } catch (error) {
    return fail(error)
  }
}
