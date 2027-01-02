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

const SHOWCASE_ART = "/trophy-showcase";

function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { dateStyle: "medium" }).toUpperCase();
}

/** Renders the trophy artwork. Each exhibit uses a photoreal 3D render on black; screen blending melts the black into the room. */
function TrophyArtwork({ award }: { award: TrophyAward }) {
  if (award.category === "ring") {
    return (
      <div className="dge-ring-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${SHOWCASE_ART}/ring.webp`} alt={award.name} draggable={false} />
      </div>
    );
  }

  if (award.category === "mvp") {
    return (
      <div className="dge-crystal-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${SHOWCASE_ART}/mvp.webp`} alt={award.name} draggable={false} />
      </div>
    );
  }

  if (award.category === "rookie") {
    return (
      <div className="dge-wing-art">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={`${SHOWCASE_ART}/rookie.webp`} alt={award.name} draggable={false} />
      </div>
    );
  }

  if (award.category === "plaque") {
    const gold = award.tier === "gold";
    return (
      <div className={`dge-slab-art ${gold ? "gold" : "silver"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={`${SHOWCASE_ART}/${gold ? "plaque-gold" : "plaque-silver"}.webp`}
          alt={award.name}
          draggable={false}
        />
        <div className="dge-slab-engraving">
          <span className="dge-engrave-crest" aria-hidden="true">✦</span>
          <span className="dge-engrave-brand">DREAMGALAXYEST</span>
          <span className="dge-engrave-tier">
            {gold ? "SUPERNOVA GOLD" : "SILVER NOVA"}
          </span>
          {award.wins ? (
            <span className="dge-engrave-wins">{award.wins} WINS</span>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="dge-cup-art">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={`${SHOWCASE_ART}/cup.webp`} alt={award.name} draggable={false} />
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
      <div className="dge-room-aurora" aria-hidden="true" />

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
