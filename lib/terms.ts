export type TermsSection = { id: string; heading: string; paragraphs: string[] }

/** Single source of truth for the Terms of Service: rendered on /terms and in the acceptance modal. */
export const TERMS_EFFECTIVE = 'January 2, 2027'

export const TERMS_INTRO =
  'These Terms of Service govern your use of DreamGalaxyEst, a skill-based competition, streaming and creator community platform operated by DreamGalaxyEst LLC ("DreamGalaxyEst", "we", "us"). Please read them carefully.'

export const TERMS_SECTIONS: TermsSection[] = [
  {
    id: 'acceptance',
    heading: '1. Acceptance of Terms',
    paragraphs: [
      'By creating an account, signing in, or using any part of DreamGalaxyEst, including Bragging Rights, Clout Books and the Partner Program, you agree to these Terms, our Privacy Policy and our Community Rules (together, the "Agreement").',
      'If you do not agree with the Agreement, do not use the platform. Continued use after an update to the Agreement means you accept the updated version.',
    ],
  },
  {
    id: 'eligibility',
    heading: '2. Age Policy & Account Verification',
    paragraphs: [
      'You must be 13 or older to create an account and to use free viewing, chat, and non-monetary CloutBucks status play. Players under 18 need a parent or guardian to approve account activity where the law requires it.',
      'You must be 18 or older to receive Stripe payouts, sign a 1099 Independent Contractor partner agreement, or take part in any paid creator earnings program.',
      'Each person may hold one account. You are responsible for the activity on your account and for keeping your password private. Identity details submitted for verification are used only to prevent duplicate accounts, meet payment and tax rules, and protect the integrity of competitions.',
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
      'Match hosts set their own player count required to start and their own minimum and maximum backing limits, starting at $0 or 0 CB. Regular gamers can sign up and stream free.',
    ],
  },
  {
    id: 'cloutbucks',
    heading: '4. CloutBucks & Status Wagering',
    paragraphs: [
      'CloutBucks (CB) are a free-to-earn in-platform status currency. You earn them through activity: watching streams, daily login streaks, chatting, clipping, and winning matches.',
      'CloutBucks have no cash value. They cannot be purchased with real money, cannot be cashed out, and are not a bank deposit, a security or a stored-value account.',
      'You may wager earned CloutBucks on live matches, from 0 CB up to the host\u2019s cap, strictly for status, rank progression and bragging rights. Wagering CloutBucks can move your position on the 7-tier hierarchy (Bronze, Silver, Gold, Platinum, Diamond, Nebula, Supernova) and can demote you. Always review the Tier Risk Warning before you lock in a wager.',
      'We may adjust CloutBucks balances to correct errors, abuse or fraud. CloutBucks are not transferable outside the platform except through features we provide.',
    ],
  },
  {
    id: 'partners',
    heading: '5. Partner Program, Payments & Stripe Connect',
    paragraphs: [
      'The Partner Program replaces the old Billing section. Applicants must prove the posted Twitch or Kick minimums, pass paperwork review and a live interview, and be approved by an administrator before the Step 3 checkout unlocks.',
      'Partner passes are the DGE Monthly Partner Pass ($30/mo, $400/mo Performance Tier) and the DGE Elite Annual Partner Pass ($100/yr, $4,800/yr Tier), which is locked and invite-only until the next platform milestone. Monthly seats are limited and re-qualified every 30 days.',
      'Partners must accept the 1099 Independent Contractor & 30-Day Seat Re-Qualification Agreement before checkout. Partners are independent contractors responsible for their own taxes.',
      'All payments, partner passes, channel subscriptions, direct creator tips and creator-controlled match backing are processed through Stripe and Stripe Connect only. PayPal is not accepted or used. Creator splits are 90% creator / 10% platform for active DGE Partners and 70% creator / 30% platform for standard creators. Tax details (1099) are collected through Stripe Connect onboarding.',
      'Unless a match is cancelled or the law requires otherwise, payments are final. If staff cancel a match, every backer is refunded in full and any rating points earned from that match are reversed. Prices are shown at checkout. Payment details are handled by Stripe, and DreamGalaxyEst never sees or stores your full card number.',
    ],
  },
  {
    id: 'conduct',
    heading: '6. Community Conduct & Fair Play',
    paragraphs: [
      'Treat every player with respect. Harassment, hate speech, threats, impersonation and sharing of private information are not allowed.',
      'No cheating, match-fixing, boosting, collusion, or use of unauthorized software. Report results honestly and play every match in good faith.',
      'We may warn, restrict, suspend or permanently remove accounts that break the Agreement, forfeit affected matches and reverse points earned unfairly. You can delete your own account at any time from Settings, subject to settling open matches and balances.',
    ],
  },
  {
    id: 'intellectual-property',
    heading: '7. Intellectual Property & Third-Party Trademarks',
    paragraphs: [
      'The DreamGalaxyEst, Bragging Rights and Clout Books names, logos, designs and software belong to DreamGalaxyEst LLC or its licensors. You may not copy, resell or build on them without written permission.',
      'Game titles, logos and trademarks shown on the platform belong to their respective owners and are not endorsed by, or affiliated with, DreamGalaxyEst. Twitch and Kick are trademarks of their respective owners.',
      'You keep ownership of the content you post. By posting, you grant us a limited, non-exclusive licence to display it on the platform for the purpose of operating the service.',
    ],
  },
  {
    id: 'liability',
    heading: '8. Limitation of Liability',
    paragraphs: [
      'DreamGalaxyEst is provided on an "as is" and "as available" basis. We work to keep the platform reliable, but we do not promise uninterrupted or error-free service.',
      'To the fullest extent permitted by law, DreamGalaxyEst LLC is not liable for indirect, incidental or consequential losses, or for losses caused by third-party services, game publishers or events outside our control.',
      'Our total liability for any claim relating to the platform is limited to the amount you paid to DreamGalaxyEst in the twelve months before the claim arose. Nothing in these Terms limits liability that cannot be limited by law.',
    ],
  },
  {
    id: 'updates',
    heading: '9. Updates to Terms',
    paragraphs: [
      'We may update these Terms as the platform grows. When we make a material change, we will update the version number and ask signed-in users to review and accept the new version before continuing.',
      'Questions about these Terms can be sent through the Support page.',
    ],
  },
]
