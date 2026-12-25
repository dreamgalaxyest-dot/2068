import type { Metadata } from 'next'
import { LegalDocument } from '@/components/legal-document'
import { POLICY_DOCS, POLICY_VERSIONS } from '@/lib/policies'

export const metadata: Metadata = { title: 'Privacy Policy' }

export default function PrivacyPage() {
  const doc = POLICY_DOCS.find((d) => d.key === 'privacy')
  if (!doc) return null
  return (
    <LegalDocument
      current="/privacy"
      title={doc.title}
      meta={`Version ${POLICY_VERSIONS.privacy}`}
      sections={doc.sections.map((s, i) => ({ id: `section-${i + 1}`, heading: s.heading, paragraphs: s.body.split('\n\n') }))}
    />
  )
}
