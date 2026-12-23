'use server'

import { revalidatePath } from 'next/cache'
import { createBracket } from '@/lib/bracket-builder'
import { createEvent, requireOwnedEvent, setEventStatus, validateEventInput } from '@/lib/events'
import { saveProfile, validateProfileInput } from '@/lib/profiles'
import { joinQueue, leaveQueue } from '@/lib/queue'
import { HttpError, requireUser } from '@/lib/session'
import { requireAccess } from '@/lib/access'
import { addStream, removeStream } from '@/lib/streams'

export type ActionState = { error?: string; ok?: boolean; id?: string }

function fail(error: unknown): ActionState {
  if (error instanceof HttpError) return { error: error.message }
  console.error('[actions] unexpected failure', error)
  return { error: 'Something went wrong. Please try again.' }
}

const field = (data: FormData, key: string) => {
  const value = data.get(key)
  return typeof value === 'string' ? value : ''
}

export async function saveProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()
    const input = validateProfileInput({
      tag: field(formData, 'tag'),
      displayName: field(formData, 'displayName'),
      region: field(formData, 'region'),
      mainGame: field(formData, 'mainGame'),
      bio: field(formData, 'bio'),
      city: field(formData, 'city'),
      state: field(formData, 'state'),
      twitch: field(formData, 'twitch'),
      youtube: field(formData, 'youtube'),
      avatar: field(formData, 'avatar'),
    })
    await saveProfile(user, input)
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function createEventAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()
    const input = validateEventInput({
      name: field(formData, 'name'),
      game: field(formData, 'game'),
      format: field(formData, 'format'),
      status: field(formData, 'status'),
      maxPlayers: field(formData, 'maxPlayers'),
      prize: field(formData, 'prize'),
      startsAt: field(formData, 'startsAt'),
    })
    const id = await createEvent(user, input)
    revalidatePath('/tournaments')
    revalidatePath('/')
    return { ok: true, id }
  } catch (error) {
    return fail(error)
  }
}

export async function updateEventStatusAction(eventId: string, status: string): Promise<ActionState> {
  try {
    const user = await requireUser()
    await setEventStatus(user, eventId, status)
    revalidatePath('/tournaments')
    revalidatePath('/')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function createBracketAction(eventId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()
    await requireOwnedEvent(user, eventId)
    const names = field(formData, 'players').split(/\r?\n/)
    await createBracket(eventId, names)
    revalidatePath('/tournaments')
    revalidatePath('/')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

/** Builds the bracket from the entrants list (when none exists yet) and sets the event live. */
export async function startTournamentAction(eventId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()
    await requireOwnedEvent(user, eventId)
    const names = field(formData, 'players').split(/\r?\n/)
    try {
      await createBracket(eventId, names)
    } catch (error) {
      // An already generated bracket is fine: the host is just starting the event.
      if (!(error instanceof HttpError && error.status === 409)) throw error
    }
    await setEventStatus(user, eventId, 'live')
    revalidatePath('/tournaments')
    revalidatePath('/')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function joinQueueAction(mode: string): Promise<ActionState> {
  try {
    const user = await requireAccess()
    const result = await joinQueue(user, mode)
    revalidatePath('/matchmaking')
    return { ok: true, id: result.matchId ?? undefined }
  } catch (error) {
    return fail(error)
  }
}

export async function leaveQueueAction(): Promise<ActionState> {
  try {
    const user = await requireUser()
    await leaveQueue(user)
    revalidatePath('/matchmaking')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function addStreamAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireAccess()
    await addStream(user, {
      url: field(formData, 'url'),
      title: field(formData, 'title'),
      eventId: field(formData, 'eventId'),
    })
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}

export async function removeStreamAction(streamId: string): Promise<ActionState> {
  try {
    const user = await requireUser()
    await removeStream(user, streamId)
    revalidatePath('/', 'layout')
    return { ok: true }
  } catch (error) {
    return fail(error)
  }
}
