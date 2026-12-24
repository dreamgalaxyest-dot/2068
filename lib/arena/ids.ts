import { FintechError } from '@/lib/fintech/errors'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: string): boolean {
  return UUID.test(value)
}

/** Match ids are uuid columns, so a malformed one would surface as a database error instead of a 404. */
export function assertMatchId(matchId: string): void {
  if (!isUuid(matchId)) throw new FintechError(404, 'Match not found.', 'match_not_found')
}
