export type TermsSection = { id: string; heading: string; paragraphs: string[] }

/** Single source of truth for the Terms of Service: rendered on /terms and in the acceptance modal. */
export const TERMS_EFFECTIVE = 'December 24, 2026'

export const TERMS_INTRO =
  'These Terms of Service govern your use of DreamGalaxyEst, a skill-based competition and community platform for players of all ages, operated by DreamGalaxyEst LLC ("DreamGalaxyEst", "we", "us"). Please read them carefully.'

export const TERMS_SECTIONS: TermsSection[] = [
  {
    id: 'acceptance',
    heading: '1. Acceptance of Terms',
    paragraphs: [
      'By creating an account, signing in, or using any part of DreamGalaxyEst, including the Bragging Rights and Clout Books experiences, you agree to these Terms, our Privacy Policy and our Community Rules (together, the "Agreement").',
      'If you do not agree with the Agreement, do not use the platform. Continued use after an update to the Agreement means you accept the updated version.',
    ],
  },
  {
    id: 'eligibility',
    heading: '2. All-Ages Eligibility & Account Verification',
    paragraphs: [
      'DreamGalaxyEst is built for players of all ages. We do not impose a minimum age to join, compete or take part in the community.',
      'Where the law requires a parent or guardian to consent to an agreement or a purchase on behalf of a younger player, that parent or guardian is responsible for providing consent and for any purchases made on the account.',
      'Each person may hold one account. You are responsible for the activity on your account and for keeping your password private. Identity details submitted for verification are used only to prevent duplicate accounts and to protect the integrity of competitions.',
      'You agree to provide accurate information and to keep it current. We may ask you to re-verify your account to protect the community.',
    ],
  },
  {
    id: 'competitions',
    heading: '3. Skill-Based Competitions & Not for Fame Matches',
    paragraphs: [
      'Every competition on DreamGalaxyEst is decided by player skill. Outcomes are determined by gameplay and verified results, not by chance.',
      'Not for Fame matches award bragging rights only, in the form of #BR and #SR points. These points carry no cash value, cannot be backed, and cannot be redeemed for money.',
      'Results are submitted by players and verified by our team. Disputed results are reviewed by staff, and the staff decision is final.',
      'Backing and crowdfunding of eligible matches involve real money. They are community support for players, are not investments, and carry no guarantee of any return.',
    ],
  },
  {
    id: 'passes',
    heading: '4. Platform Passes & CloutBucks',
    paragraphs: [
      'A DG Platform Pass unlocks competitive features for its term. The 30-Day Pass and the Annual Pass are purchased through Stripe, our payment processor, and are active from the time payment is confirmed.',
      'CloutBucks are an in-platform currency used within DreamGalaxyEst. They are sold in bundles, such as 1,000 CloutBucks for $100, and are not a bank deposit, a security or a stored-value account.',
      'Unless a match is cancelled or the law requires otherwise, purchases are final. If staff cancel a match, every backer is refunded in full and any rating points earned from that match are reversed.',
      'Prices are shown at checkout. Payment details are handled by Stripe, and DreamGalaxyEst never sees or stores your full card number.',
    ],
  },
  {
    id: 'conduct',
    heading: '5. Community Conduct & Fair Play',
    paragraphs: [
      'Treat every player with respect. Harassment, hate speech, threats, impersonation and sharing of private information are not allowed.',
      'No cheating, match-fixing, boosting, collusion, or use of unauthorized software. Report results honestly and play every match in good faith.',
      'We may warn, restrict, suspend or permanently remove accounts that break the Agreement, forfeit affected matches and reverse points earned unfairly. You can delete your own account at any time from Settings, subject to settling open matches and balances.',
    ],
  },
  {
    id: 'intellectual-property',
    heading: '6. Intellectual Property & Third-Party Trademarks',
    paragraphs: [
      'The DreamGalaxyEst, Bragging Rights and Clout Books names, logos, designs and software belong to DreamGalaxyEst LLC or its licensors. You may not copy, resell or build on them without written permission.',
      'Game titles, logos and trademarks shown on the platform belong to their respective owners and are not endorsed by, or affiliated with, DreamGalaxyEst.',
      'You keep ownership of the content you post. By posting, you grant us a limited, non-exclusive licence to display it on the platform for the purpose of operating the service.',
    ],
  },
  {
    id: 'liability',
    heading: '7. Limitation of Liability',
    paragraphs: [
      'DreamGalaxyEst is provided on an "as is" and "as available" basis. We work to keep the platform reliable, but we do not promise uninterrupted or error-free service.',
      'To the fullest extent permitted by law, DreamGalaxyEst LLC is not liable for indirect, incidental or consequential losses, or for losses caused by third-party services, game publishers or events outside our control.',
      'Our total liability for any claim relating to the platform is limited to the amount you paid to DreamGalaxyEst in the twelve months before the claim arose. Nothing in these Terms limits liability that cannot be limited by law.',
    ],
  },
  {
    id: 'updates',
    heading: '8. Updates to Terms',
    paragraphs: [
      'We may update these Terms as the platform grows. When we make a material change, we will update the version number and ask signed-in users to review and accept the new version before continuing.',
      'Questions about these Terms can be sent through the Support page.',
    ],
  },
]
