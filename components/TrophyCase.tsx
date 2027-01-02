"use client";

import "./TrophyCase.css";

export type TrophyAward = {
  id: string;
  name: string;
  description?: string;
  category:
    | "championship"
    | "ring"
    | "mvp"
    | "rookie"
    | "plaque";
  tier?: "silver" | "gold" | "diamond";
  earnedAt?: string;
  wins?: number;
  imageUrl?: string;
  /** True when the signed-in owner has earned this award. */
  earned?: boolean;
  /** Live current holder of a championship award, from championship_holders. */
  holder?: string | null;
  holderSince?: string;
  /** How the award is earned, shown when it is still open. */
  requirement?: string;
  /** Number of players inducted with this plaque. */
  inductees?: number;
};

type TrophyCaseProps = {
  awards: TrophyAward[];
  ownerName: string;
  earnedCount?: number;
};

const awardDesigns = [
  { category: "championship", label: "WORLD CHAMPIONSHIP CUP" },
  { category: "ring", label: "WORLD CHAMPIONSHIP RING" },
  { category: "mvp", label: "MVP TROPHY" },
  { category: "rookie", label: "ROOKIE OF THE YEAR" },
  { category: "plaque", label: "COLLECTOR PLAQUES" },
] as const;

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { dateStyle: "medium" }).toUpperCase();
}

function TrophyArtwork({ award }: { award: TrophyAward }) {
  if (award.category === "ring") {
    return (
      <div className="dge-ring-art">
        <div className="dge-ring-stone">✦</div>
      </div>
    );
  }

  if (award.category === "mvp") {
    return (
      <div className="dge-crystal-art">
        <div className="dge-crystal-orbit" />
        <div className="dge-crystal-shape">✧</div>
      </div>
    );
  }

  if (award.category === "rookie") {
    // Silver winged statuette with cyan light seams, like the reference.
    return (
      <div className="dge-wing-art" aria-hidden="true">
        <svg viewBox="0 0 170 200" role="presentation">
          <defs>
            <linearGradient id="dgeWingSilver" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="35%" stopColor="#c3d0e6" />
              <stop offset="68%" stopColor="#72819e" />
              <stop offset="100%" stopColor="#e6eefb" />
            </linearGradient>
            <linearGradient id="dgeWingCyan" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#d5fbff" />
              <stop offset="100%" stopColor="#38c9ff" />
            </linearGradient>
          </defs>
          {/* Left wing blades */}
          <path
            d="M82 176 C 74 142 58 116 28 88 C 54 98 76 118 88 146 Z"
            fill="url(#dgeWingSilver)"
            stroke="#e9f8ff"
            strokeWidth="1.2"
          />
          <path
            d="M84 162 C 78 122 66 92 42 58 C 66 74 84 100 92 134 Z"
            fill="url(#dgeWingSilver)"
            stroke="#e9f8ff"
            strokeWidth="1.2"
          />
          <path
            d="M86 150 C 84 108 84 76 82 42 C 94 72 98 108 96 150 Z"
            fill="url(#dgeWingSilver)"
            stroke="#e9f8ff"
            strokeWidth="1.2"
          />
          {/* Right wing blades */}
          <path
            d="M88 176 C 96 142 112 116 142 88 C 116 98 94 118 82 146 Z"
            fill="url(#dgeWingSilver)"
            stroke="#e9f8ff"
            strokeWidth="1.2"
          />
          <path
            d="M86 162 C 92 122 104 92 128 58 C 104 74 86 100 78 134 Z"
            fill="url(#dgeWingSilver)"
            stroke="#e9f8ff"
            strokeWidth="1.2"
          />
          <path
            d="M84 150 C 86 108 86 76 88 42 C 76 72 72 108 74 150 Z"
            fill="url(#dgeWingSilver)"
            stroke="#e9f8ff"
            strokeWidth="1.2"
          />
          {/* Cyan light seams */}
          <path
            d="M85 170 L 85 60 M 64 132 C 58 114 50 100 38 86 M 106 132 C 112 114 120 100 132 86"
            fill="none"
            stroke="url(#dgeWingCyan)"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          {/* Base */}
          <path
            d="M58 176 H 112 L 124 194 H 46 Z"
            fill="url(#dgeWingSilver)"
            stroke="#dff4ff"
            strokeWidth="1.5"
          />
          <path d="M52 187 H 118" fill="none" stroke="#5fe0ff" strokeWidth="2.2" />
        </svg>
      </div>
    );
  }

  if (award.category === "plaque") {
    const gold = award.tier === "gold";
    return (
      <div className={`dge-slab ${gold ? "gold" : "silver"}`}>
        <span className="dge-slab-crest">BR</span>
        <span className="dge-slab-brand">DREAMGALAXYEST</span>
        <span className="dge-slab-tier">
          {gold ? "SUPERNOVA GOLD" : "SILVER NOVA"}
        </span>
        {award.wins ? (
          <span className="dge-slab-wins">{award.wins} WINS</span>
        ) : null}
      </div>
    );
  }

  return (
    <div className="dge-cup-art">
      <svg viewBox="0 0 180 190" role="img" aria-label="Championship trophy">
        <defs>
          <linearGradient id="dgeMetal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="35%" stopColor="#9aa9c4" />
            <stop offset="60%" stopColor="#e4c77b" />
            <stop offset="100%" stopColor="#596a8b" />
          </linearGradient>
          <radialGradient id="dgeGalaxy" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="40%" stopColor="#a48bff" />
            <stop offset="100%" stopColor="#2a1c66" stopOpacity="0" />
          </radialGradient>
        </defs>
        <path
          d="M55 18 H125 L119 88
          Q116 115 103 125 L103 153 H77
          V125 Q64 115 61 88 Z"
          fill="url(#dgeMetal)"
          stroke="#d8eaff"
          strokeWidth="3"
        />
        <ellipse
          className="dge-galaxy-core"
          cx="90"
          cy="52"
          rx="21"
          ry="9"
          fill="url(#dgeGalaxy)"
          transform="rotate(-18 90 52)"
        />
        <path
          d="M55 30 H27 Q22 85 67 94
          M125 30 H153 Q158 85 113 94"
          fill="none"
          stroke="url(#dgeMetal)"
          strokeWidth="11"
        />
        <path d="M79 150 H101 L110 166 H70 Z" fill="url(#dgeMetal)" />
        <path
          d="M57 166 H123 V180 H57 Z"
          fill="url(#dgeMetal)"
          stroke="#bdeaff"
          strokeWidth="2"
        />
        <path
          d="M90 39 L98 61 L90 78 L82 61 Z"
          fill="#8b75ff"
          stroke="#fff"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
}

/** Live status line for a championship award: who holds it now, and whether the owner earned it. */
function championshipMeta(award: TrophyAward) {
  const parts: string[] = [
    award.holder ? `HELD BY ${award.holder.toUpperCase()}` : "UNCLAIMED",
  ];
  if (award.holderSince) parts.push(`SINCE ${formatDate(award.holderSince)}`);
  if (award.earned) parts.push(`EARNED BY YOU${award.earnedAt ? ` ${formatDate(award.earnedAt)}` : ""}`);
  return parts.join(" · ");
}

/** Milestone plaque status: milestone, whether the owner earned it, and how many are inducted. */
function plaqueMeta(awards: TrophyAward[]) {
  return awards
    .map((award) => {
      const label = award.tier ? award.tier.toUpperCase() : award.name.toUpperCase();
      const milestone = award.wins !== undefined ? ` · ${award.wins} WINS` : "";
      const state = award.earned ? "EARNED" : "LOCKED";
      return `${label} ${state}${milestone}${
        award.inductees !== undefined ? ` · ${award.inductees} INDUCTED` : ""
      }`;
    })
    .join(" · ");
}

export default function TrophyCase({ awards, ownerName, earnedCount }: TrophyCaseProps) {
  const earned = earnedCount ?? awards.filter((award) => award.earned).length;
  return (
    <section
      className="dge-trophy-case"
      aria-label={`${ownerName} trophy case`}
    >
      <div className="dge-room-floor" aria-hidden="true" />

      <header className="dge-trophy-header">
        <p className="dge-brand">DREAMGALAXYEST</p>
        <div className="dge-subtitle-row">
          <span className="dge-line" aria-hidden="true" />
          <h1>AWARDS &amp; ACCOLADES SHOWCASE</h1>
          <span className="dge-line" aria-hidden="true" />
        </div>
        <span className="dge-tagline">THE HALL OF BRAGGING RIGHTS</span>
      </header>

      <div className="dge-owner">
        <span className="dge-owner-label">CHAMPION PROFILE</span>
        <div className="dge-owner-row">
          <span className="dge-owner-chip" aria-hidden="true">
            ✦
          </span>
          <h2>{ownerName}</h2>
          <span className="dge-owner-chip" aria-hidden="true">
            ✦
          </span>
        </div>
        <span className="dge-owner-count">
          {earned} {earned === 1 ? "AWARD" : "AWARDS"} EARNED BY YOU · LIVE SHOWCASE
        </span>
      </div>

      <div className="dge-award-gallery">
        {awardDesigns.map((design) => {
          const categoryAwards = awards.filter(
            (award) => award.category === design.category
          );
          if (categoryAwards.length === 0) return null;
          const isChampionship = design.category !== "plaque";
          // Live exhibits glow; open or unearned ones stay visible but dimmed.
          const live = isChampionship
            ? categoryAwards.some((award) => award.holder || award.earned)
            : categoryAwards.some((award) => award.earned);

          return (
            <section
              key={design.category}
              className={`dge-exhibit ${design.category}${live ? " live" : " unclaimed"}`}
              aria-label={design.label}
            >
                <div className="dge-spot" aria-hidden="true" />
                <div className="dge-stage">
                  <div className="dge-awards-row">
                    {categoryAwards.map((award) => (
                      <article className="dge-award" key={award.id}>
                        <div className="dge-artwork">
                          {award.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={award.imageUrl} alt={award.name} />
                          ) : (
                            <TrophyArtwork award={award} />
                          )}
                        </div>
                      </article>
                    ))}
                  </div>
                  <div className="dge-pedestal" aria-hidden="true">
                    <span className="dge-pedestal-top" />
                    <span className="dge-pedestal-front" />
                    <span className="dge-pedestal-glow" />
                  </div>
                </div>

                <div className="dge-plaque">
                  <h3 className="dge-plaque-title">{design.label}</h3>
                  {isChampionship ? (
                    categoryAwards.map((award) => (
                      <p key={award.id} className="dge-plaque-status">
                        {championshipMeta(award)}
                      </p>
                    ))
                  ) : (
                    <p className="dge-plaque-meta">{plaqueMeta(categoryAwards)}</p>
                  )}
                  {categoryAwards.some((award) => award.description) ? (
                    <p className="dge-plaque-desc">
                      {categoryAwards
                        .map((award) => award.description)
                        .filter(Boolean)
                        .join(" ")}
                    </p>
                  ) : null}
                </div>
              </section>
            );
        })}
      </div>

      <footer className="dge-trophy-footer">
        DREAM GALAXY EST · BRAGGING RIGHTS ARE EARNED
      </footer>
    </section>
  );
}
