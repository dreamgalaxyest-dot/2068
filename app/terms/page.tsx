import type { Metadata } from 'next'
import { LegalDocument } from '@/components/legal-document'
import { POLICY_VERSIONS } from '@/lib/policies'
import { TERMS_EFFECTIVE, TERMS_INTRO, TERMS_SECTIONS } from '@/lib/terms'

export const metadata: Metadata = {
  title: 'Terms of Service',
  description: 'The Terms of Service for DreamGalaxyEst, a skill-based competition and creator community platform (13+ free play, 18+ for payouts and partner contracts).',
}

export default function TermsPage() {
  return (
    <LegalDocument
      current="/terms"
      title="Terms of Service"
      meta={`Effective ${TERMS_EFFECTIVE} · Version ${POLICY_VERSIONS.terms}`}
      intro={TERMS_INTRO}
      sections={TERMS_SECTIONS}
    />
  )
}
