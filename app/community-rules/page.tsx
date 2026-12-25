import type { Metadata } from 'next'
import { LegalDocument } from '@/components/legal-document'
import { POLICY_DOCS, POLICY_VERSIONS } from '@/lib/policies'

export const metadata: Metadata = { title: 'Community Rules' }

export default function CommunityRulesPage() {
  const doc = POLICY_DOCS.find((d) => d.key === 'fairPlay')
  if (!doc) return null
  return (
    <LegalDocument
      current="/community-rules"
      title="Community Rules"
      meta={`${doc.title} · Version ${POLICY_VERSIONS.fairPlay}`}
      sections={doc.sections.map((s, i) => ({ id: `section-${i + 1}`, heading: s.heading, paragraphs: s.body.split('\n\n') }))}
    />
  )
}
