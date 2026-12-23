import type { GrantHistoryRow } from '@/lib/fintech/admin-grant'

const dateFormat = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

export function GrantHistory({ rows }: { rows: GrantHistoryRow[] }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No CloutBucks have been granted yet. Grants you make above will show up here.</p>
  }

  return (
    <ul className="flex flex-col divide-y divide-border">
      {rows.map((row) => (
        <li key={row.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-3">
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold">{row.recipientName ?? 'Removed account'}</span>
            <span className="truncate text-xs text-muted-foreground">
              {row.recipientEmail ?? 'Account deleted'}
              {row.grantedByEmail ? ` · granted by ${row.grantedByEmail}` : ''}
            </span>
            {row.note ? <span className="mt-1 text-xs text-foreground/80">{row.note}</span> : null}
          </span>
          <span className="flex flex-col items-end">
            <span className="font-semibold text-primary tabular-nums">
              +{row.cloutbucks.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} CB
            </span>
            <time dateTime={row.createdAt.toISOString()} className="text-xs text-muted-foreground">
              {dateFormat.format(row.createdAt)}
            </time>
          </span>
        </li>
      ))}
    </ul>
  )
}
