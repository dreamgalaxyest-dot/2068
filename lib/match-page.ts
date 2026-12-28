import 'server-only'
import { pool } from '@/lib/db'
import type { MatchTicketData } from '@/components/matches/DGMatchTicket'
import type { AutoMatch, LobbyFormat } from '@/lib/queue'
import { getLobbyMatch, listOpenLobbies } from '@/lib/lobby'
import { getMatchTicket } from '@/lib/social/match-tickets'
import { listScheduledMatches, type ScheduledMatch } from '@/lib/scheduled-matches'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const LOBBY_FORMAT_LABEL: Record<LobbyFormat, string> = {
  team: 'Team',
  '1v1': '1v1 Duel',
  koth: 'King of the Hill',
}

/** Never show a raw room id (SOLO-ZZBBPK...) or a generic "Side A" name as a match title. */
export function isGenericTitle(title: string | null | undefined): boolean {
  const t = (title ?? '').trim()
  return !t || /^open challenge$/i.test(t) || /^match\s+[a-z0-9-]{4,}$/i.test(t) || /^solo[-_]/i.test(t) || UUID.test(t) || /^[A-Za-z0-9]{1,4}-[A-Za-z0-9]{4,}$/.test(t)
}

export function lobbyTitle(match: Pick<AutoMatch, 'game' | 'format'>, hostName: string): string {
  const game = match.game?.trim()
  const format = LOBBY_FORMAT_LABEL[match.format] ?? match.format
  if (game && !isGenericTitle(game)) return `${game} · ${format}`
  return `${hostName || 'Host'}'s ${format} Open Challenge`
}

export function arenaTitle(gameTitle: string | null | undefined, genre: string, mode: string): string {
  const game = (gameTitle ?? '').trim()
  if (game && !isGenericTitle(game)) return game
  const genreLabel = genre
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
  return `${genreLabel || 'Arena'} · ${mode === 'team' ? 'Team' : mode === 'solo' ? 'Solo Run' : '1v1 Duel'}`
}

export type MatchPlayerView = {
  id: string
  name: string
  tag: string
  tier: string
  sr: number
  br: number
  hometown: string
  avatar: string
  record: string
  oddsTag: 'FAVORITE' | 'UNDERDOG' | 'TIE' | 'OPEN'
}

export type ArenaMatchDetail = {
  id: string
  hostId: string
  gameTitle: string
  genre: string
  mode: string
  platform: string
  status: string
  createdAt: string
  winnerId: string | null
  players: {
    userId: string
    side: 'A' | 'B'
    tag: string
    tier: string
    sr: number
    br: number
    hometown: string
    avatar: string
    record: string
    oddsTag: 'FAVORITE' | 'UNDERDOG' | 'TIE'
  }[]
}

/** Full arena match with real gamertags, tiers and records, read straight from SQL. */
export async function getArenaMatchDetail(matchId: string): Promise<ArenaMatchDetail | null> {
  if (!UUID.test(matchId)) return null
  try {
    const matchRes = await pool.query<{
      id: string
      host_id: string
      game_title: string | null
      genre: string
      mode: string
      platform: string
      status: string
      created_at: Date
      winner_id: string | null
    }>(
      `SELECT id::text, host_id, game_title, genre, mode, platform, status, created_at, winner_id
         FROM arena_matches WHERE id = $1 LIMIT 1`,
      [matchId],
    )
    const match = matchRes.rows[0]
    if (!match) return null
    const partRes = await pool.query<{
      user_id: string
      side: 'A' | 'B'
      username: string | null
      name: string | null
      tier: string | null
      sr: number | null
      br: number | null
      hometown: string | null
      avatar: string | null
    }>(
      `SELECT p.user_id, p.side, pr.username, u.name, pr.rank_tier AS tier, pr.skill_rating AS sr, pr.backer_rating AS br,
              COALESCE(NULLIF(pr.hometown, ''), NULLIF(trim(concat_ws(', ', NULLIF(pr.city, ''), NULLIF(pr.state, ''))), '')) AS hometown,
              pr.avatar_url AS avatar
         FROM arena_match_participants p
         LEFT JOIN user_profiles pr ON pr.user_id = p.user_id
         LEFT JOIN "user" u ON u.id = p.user_id
        WHERE p.match_id = $1
        ORDER BY p.side ASC, p.is_captain DESC`,
      [matchId],
    )
    const srA = Math.max(...partRes.rows.filter((p) => p.side === 'A').map((p) => Number(p.sr ?? 500)), 0)
    const srB = Math.max(...partRes.rows.filter((p) => p.side === 'B').map((p) => Number(p.sr ?? 500)), 0)
    const oddFor = (side: 'A' | 'B'): 'FAVORITE' | 'UNDERDOG' | 'TIE' => {
      if (!partRes.rows.some((p) => p.side === 'B')) return 'TIE'
      const mine = side === 'A' ? srA : srB
      const theirs = side === 'A' ? srB : srA
      return mine > theirs ? 'FAVORITE' : mine < theirs ? 'UNDERDOG' : 'TIE'
    }
    const players = partRes.rows.map((p) => ({
      userId: p.user_id,
      side: p.side,
      tag: (p.username || p.name || 'player').trim(),
      tier: p.tier ?? 'Beggar',
      sr: Number(p.sr ?? 500),
      br: Number(p.br ?? 500),
      hometown: p.hometown ?? '',
      avatar: p.avatar ?? '',
      record: '0-0',
      oddsTag: oddFor(p.side),
    }))
    return {
      id: match.id,
      hostId: match.host_id,
      gameTitle: match.game_title ?? '',
      genre: match.genre,
      mode: match.mode,
      platform: match.platform,
      status: match.status,
      createdAt: match.created_at instanceof Date ? match.created_at.toISOString() : String(match.created_at),
      winnerId: match.winner_id,
      players,
    }
  } catch (error) {
    console.error('[match-page] arena match lookup failed', error)
    return null
  }
}

export type MatchPageView = {
  kind: 'arena' | 'lobby' | 'ticket'
  id: string
  matchId: string
  title: string
  formatLabel: string
  status: string
  isOpen: boolean
  isLive: boolean
  hostId: string | null
  hostName: string
  game: string
  ticket: MatchTicketData
  ticketOnRecord: boolean
  lobby: AutoMatch | null
  arena: ArenaMatchDetail | null
  isPlayer: boolean
  isHost: boolean
  canJoin: boolean
  joinKind: 'arena' | 'lobby' | null
  viewerSide: 'A' | 'B' | null
  liveHref: string | null
  lobbyHref: string | null
  platform: string
  crossplay: boolean
}

function emptyTicket(matchId: string, gameTitle: string, matchType: string): MatchTicketData {
  return {
    id: matchId,
    ticket_code: `DG-${matchId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8).toUpperCase()}`,
    game_title: gameTitle,
    match_type: matchType,
    scheduled_date: null,
    status: 'open',
    wager_cb: 0,
    winner_id: null,
    player1_id: '',
    player1_gamertag: 'player',
    player1_sr: 500,
    player1_tier: 'Beggar',
    player1_odds_tag: 'OPEN',
    player2_id: null,
    player2_odds_tag: 'OPEN',
  }
}

/**
 * Resolves any match id (arena match UUID, lobby/auto-match doc id, scheduled ticket id) into one page model.
 * Used by /matches/[id] so open matches never fall through to the 404 page.
 */
export async function resolveMatchPage(matchId: string, viewerId: string | null): Promise<MatchPageView | null> {
  if (!/^[A-Za-z0-9-]{1,64}$/.test(matchId)) return null

  const [ticketRow, lobby, arena] = await Promise.all([
    getMatchTicket(matchId).catch(() => null),
    getLobbyMatch(matchId).catch(() => null),
    getArenaMatchDetail(matchId).catch(() => null),
  ])

  if (!ticketRow && !lobby && !arena) return null

  const isArena = !!arena
  const hostPlayer = arena?.players.find((p) => p.userId === arena.hostId) ?? arena?.players.find((p) => p.side === 'A') ?? arena?.players[0]
  const lobbyHost = lobby?.members.find((m) => m.id === lobby.hostId) ?? lobby?.members[0]
  const hostId = arena?.hostId ?? lobby?.hostId ?? ticketRow?.player1_id ?? null
  const hostName = hostPlayer?.tag ?? lobbyHost?.name ?? ticketRow?.player1_gamertag ?? 'Host'

  const formatLabel = arena
    ? arena.mode === 'team'
      ? 'Team'
      : arena.mode === 'solo'
        ? 'Solo Run'
        : '1v1 Duel'
    : lobby
      ? LOBBY_FORMAT_LABEL[lobby.format] ?? lobby.format
      : ticketRow?.match_type || '1v1 Duel'

  const rawTitle = ticketRow?.game_title
  let title: string
  if (rawTitle && !isGenericTitle(rawTitle) && !(lobby && !lobby.game)) {
    title = rawTitle
  } else if (arena) {
    title = arenaTitle(arena.gameTitle, arena.genre, arena.mode)
  } else if (lobby) {
    title = lobbyTitle(lobby, lobbyHost?.name ?? hostName)
  } else {
    title = isGenericTitle(rawTitle) ? `${hostName}'s ${formatLabel} Open Challenge` : String(rawTitle)
  }
  // A newly created lobby ticket starts as "Open challenge" until setup saves the game; prefer the real lobby title.
  if (lobby && isGenericTitle(rawTitle)) title = lobbyTitle(lobby, lobbyHost?.name ?? hostName)

  const game = arena?.gameTitle?.trim() || lobby?.game?.trim() || (!isGenericTitle(rawTitle) ? String(rawTitle) : '')

  let ticket: MatchTicketData
  if (ticketRow) {
    ticket = { ...ticketRow, game_title: title, match_type: ticketRow.match_type || formatLabel }
  } else if (arena) {
    const p1 = arena.players.find((p) => p.side === 'A')
    const p2 = arena.players.find((p) => p.side === 'B')
    ticket = {
      ...emptyTicket(matchId, title, formatLabel),
      status: arena.status === 'live' ? 'locked_in_escrow' : arena.status === 'settled' ? 'settled' : 'open',
      winner_id: arena.winnerId,
      player1_id: p1?.userId ?? arena.hostId,
      player1_gamertag: p1?.tag ?? hostName,
      player1_hometown: p1?.hometown ?? null,
      player1_avatar: p1?.avatar ?? null,
      player1_sr: p1?.sr ?? 500,
      player1_tier: p1?.tier ?? 'Beggar',
      player1_record: p1?.record ?? '0-0',
      player1_odds_tag: p1?.oddsTag ?? 'TIE',
      player2_id: p2?.userId ?? null,
      player2_gamertag: p2?.tag ?? null,
      player2_hometown: p2?.hometown ?? null,
      player2_avatar: p2?.avatar ?? null,
      player2_sr: p2?.sr ?? null,
      player2_tier: p2?.tier ?? null,
      player2_record: p2?.record ?? null,
      player2_odds_tag: p2?.oddsTag ?? 'OPEN',
    }
  } else if (lobby) {
    const p1 = lobby.members.find((m) => m.side === 'A' && m.state === 'admitted') ?? lobby.members.find((m) => m.id === lobby.hostId) ?? lobby.members[0]
    const p2 = lobby.members.find((m) => m.id !== p1?.id && m.state === 'admitted') ?? lobby.members.find((m) => m.id !== p1?.id) ?? null
    ticket = {
      ...emptyTicket(matchId, title, formatLabel),
      status: lobby.status === 'live' ? 'locked_in_escrow' : lobby.status === 'complete' ? 'settled' : 'open',
      player1_id: p1?.id ?? lobby.hostId,
      player1_gamertag: p1?.name ?? hostName,
      player1_odds_tag: p2 ? 'TIE' : 'OPEN',
      player2_id: p2?.id ?? null,
      player2_gamertag: p2?.name ?? null,
      player2_odds_tag: p2 ? 'TIE' : 'OPEN',
    }
  } else {
    ticket = { ...(ticketRow as unknown as MatchTicketData), game_title: title }
  }

  const isHost = !!viewerId && viewerId === hostId
  const arenaIsPlayer = !!viewerId && !!arena?.players.some((p) => p.userId === viewerId)
  const lobbyIsPlayer = !!viewerId && !!lobby?.members.some((m) => m.id === viewerId)
  const isPlayer = arenaIsPlayer || lobbyIsPlayer || (!!viewerId && ticketRow != null && [ticketRow.player1_id, ticketRow.player2_id].includes(viewerId))

  const arenaOpen = !!arena && arena.status === 'open' && arena.mode !== 'solo' && !arena.players.some((p) => p.side === 'B')
  const lobbyOpen = !!lobby && lobby.status === 'matched' && (lobby.members.filter((m) => m.state === 'admitted' && m.side === 'B').length === 0 || lobby.open)
  const canJoin = !!viewerId && !isHost && !isPlayer && (arenaOpen || lobbyOpen)
  const joinKind: 'arena' | 'lobby' | null = canJoin ? (arenaOpen ? 'arena' : lobbyOpen ? 'lobby' : null) : null

  const viewerSide: 'A' | 'B' | null =
    (viewerId && arena?.players.find((p) => p.userId === viewerId)?.side) ||
    (viewerId && lobby?.members.find((m) => m.id === viewerId)?.side) ||
    (viewerId && ticketRow && ticketRow.player1_id === viewerId ? 'A' : null) ||
    (viewerId && ticketRow && ticketRow.player2_id === viewerId ? 'B' : null) ||
    null

  const isOpen = isArena
    ? arena!.status === 'open'
    : lobby
      ? lobby.status === 'matched'
      : ticket.status === 'open' || (ticket.status === 'locked_in_escrow' && !ticket.player2_id)
  const isLive = isArena ? arena!.status === 'live' : lobby ? lobby.status === 'live' : false

  return {
    kind: isArena ? 'arena' : lobby ? 'lobby' : 'ticket',
    id: matchId,
    matchId,
    title,
    formatLabel,
    status: isArena ? arena!.status : lobby ? lobby.status : String(ticket.status),
    isOpen,
    isLive,
    hostId,
    hostName,
    game,
    ticket,
    ticketOnRecord: !!ticketRow,
    lobby,
    arena,
    isPlayer,
    isHost,
    canJoin,
    joinKind,
    viewerSide,
    liveHref: lobby?.stream?.url ?? null,
    lobbyHref: lobby ? `/lobby/${lobby.id}` : null,
    platform: arena?.platform ?? ticketRow?.platform ?? '',
    crossplay: false,
  }
}

export type LiveFeedItem = {
  id: string
  href: string
  title: string
  subtitle: string
  kind: 'match' | 'lobby' | 'stream'
  status: 'live' | 'open'
  badge: string
}

export type LiveFeed = {
  scheduled: ScheduledMatch[]
  items: LiveFeedItem[]
}

/**
 * Live now feed: every scheduled match marked live, arena matches with status = live, live Go Live lobbies and
 * active live_streams broadcasts. Never reports "nothing live" while any of these exists.
 */
export async function listLiveFeed(limit = 60): Promise<LiveFeed> {
  const scheduled = await listScheduledMatches(['live'], limit).catch(() => [] as ScheduledMatch[])
  const items: LiveFeedItem[] = []
  const seen = new Set<string>()

  for (const m of scheduled) {
    const key = `match:${m.id}`
    seen.add(key)
    items.push({
      id: m.id,
      href: `/matches/${m.id}`,
      title: m.title,
      subtitle: `${m.game} · ${m.players.map((p) => p.name).filter(Boolean).join(' vs ') || m.hostName}`,
      kind: 'match',
      status: 'live',
      badge: 'Live match',
    })
  }

  try {
    const { rows } = await pool.query<{ id: string; game_title: string | null; genre: string; mode: string; host: string | null }>(
      `SELECT m.id::text, m.game_title, m.genre, m.mode,
              COALESCE(NULLIF(p.username, ''), u.name, 'Player') AS host
         FROM arena_matches m
         LEFT JOIN user_profiles p ON p.user_id = m.host_id
         LEFT JOIN "user" u ON u.id = m.host_id
        WHERE m.status = 'live'
        ORDER BY m.started_at DESC NULLS LAST, m.created_at DESC
        LIMIT $1`,
      [limit],
    )
    for (const r of rows) {
      if (seen.has(`match:${r.id}`)) continue
      items.push({
        id: r.id,
        href: `/matches/${r.id}`,
        title: arenaTitle(r.game_title, r.genre, r.mode),
        subtitle: `Hosted by ${r.host ?? 'Player'}`,
        kind: 'match',
        status: 'live',
        badge: 'Live match',
      })
    }
  } catch (error) {
    console.error('[match-page] live arena feed failed', error)
  }

  try {
    const lobbies = await listOpenLobbies(200)
    for (const l of lobbies) {
      if (l.status !== 'live') continue
      const host = l.members.find((m) => m.id === l.hostId)?.name ?? l.players.find((p) => p.id === l.hostId)?.name ?? 'Host'
      items.push({
        id: l.id,
        href: `/matches/${l.id}`,
        title: lobbyTitle(l, host),
        subtitle: `Live · ${l.members.filter((m) => m.state === 'admitted').map((m) => m.name).join(' vs ') || host}`,
        kind: 'lobby',
        status: 'live',
        badge: 'Live lobby',
      })
    }
  } catch (error) {
    console.error('[match-page] live lobby feed failed', error)
  }

  try {
    const { rows } = await pool.query<{ stream_key: string; title: string | null; broadcaster: string | null }>(
      `SELECT s.stream_key, s.external_stream_url AS title,
              COALESCE(NULLIF(p.username, ''), u.name, 'Broadcaster') AS broadcaster
         FROM live_streams s
         LEFT JOIN "user" u ON u.id = s.broadcaster_id
         LEFT JOIN user_profiles p ON p.user_id = s.broadcaster_id
        WHERE s.status = 'live'
        ORDER BY s.started_at DESC NULLS LAST
        LIMIT $1`,
      [limit],
    )
    for (const r of rows) {
      if (seen.has(`stream:${r.stream_key}`)) continue
      items.push({
        id: r.stream_key,
        href: `/live/${r.stream_key}`,
        title: `${r.broadcaster ?? 'Broadcaster'} is live`,
        subtitle: r.title ? `Streaming on ${r.title}` : 'Live broadcast on Dream Galaxy EST',
        kind: 'stream',
        status: 'live',
        badge: 'Live broadcast',
      })
    }
  } catch (error) {
    console.error('[match-page] live stream feed failed', error)
  }

  return { scheduled, items: items.slice(0, limit) }
}

/** Live arena matches as lightweight cards for the matches page. */
export async function listLiveArenaMatches(limit = 24) {
  try {
    const { rows } = await pool.query<{ id: string; game_title: string | null; genre: string; mode: string; host: string | null; started_at: Date | null }>(
      `SELECT m.id::text, m.game_title, m.genre, m.mode,
              COALESCE(NULLIF(p.username, ''), u.name, 'Player') AS host, m.started_at
         FROM arena_matches m
         LEFT JOIN user_profiles p ON p.user_id = m.host_id
         LEFT JOIN "user" u ON u.id = m.host_id
        WHERE m.status = 'live'
        ORDER BY m.started_at DESC NULLS LAST, m.created_at DESC LIMIT $1`,
      [limit],
    )
    return rows.map((r) => ({
      id: r.id,
      title: arenaTitle(r.game_title, r.genre, r.mode),
      host: r.host ?? 'Player',
      href: `/matches/${r.id}`,
    }))
  } catch (error) {
    console.error('[match-page] live arena list failed', error)
    return []
  }
}
