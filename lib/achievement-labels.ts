// lib/achievement-labels.ts
// Static per-tier badge content — shared by the public metadata endpoint
// (app/api/badge-metadata/[id]/route.ts) and the achievements list endpoint
// (app/api/achievements/route.ts). No DB/chain awareness, same shape as
// lib/check-in-labels.ts.
import { BADGE_TIER } from "@/lib/contracts/achievement-badge";

// `image` is an absolute URL — unlike the rest of this app, NFT metadata is
// resolved by arbitrary external wallets/explorers with no concept of "this
// site's origin," and the contract's own `uri()` already permanently points
// at ruangpijar.vercel.app. Reuses the existing streak mascot as a
// placeholder for all three tiers until dedicated badge artwork exists.
export const BADGE_TIERS = [
  {
    tier: BADGE_TIER.STREAK_7,
    key: "STREAK_7",
    label: "Streak 7 Hari",
    threshold: 7,
    name: "Streak 7 Hari",
    description:
      "Lencana pencapaian streak 7 hari berturut-turut check-in di RuangPijar.",
    image: "https://ruangpijar.vercel.app/maskot-pijar/Streak.webp",
    attributes: [
      { trait_type: "Tier", value: "Streak 7" },
      { trait_type: "Streak Length (days)", value: 7 },
    ],
  },
  {
    tier: BADGE_TIER.STREAK_30,
    key: "STREAK_30",
    label: "Streak 30 Hari",
    threshold: 30,
    name: "Streak 30 Hari",
    description:
      "Lencana pencapaian streak 30 hari berturut-turut check-in di RuangPijar.",
    image: "https://ruangpijar.vercel.app/maskot-pijar/Streak.webp",
    attributes: [
      { trait_type: "Tier", value: "Streak 30" },
      { trait_type: "Streak Length (days)", value: 30 },
    ],
  },
  {
    tier: BADGE_TIER.STREAK_90,
    key: "STREAK_90",
    label: "Streak 90 Hari",
    threshold: 90,
    name: "Streak 90 Hari",
    description:
      "Lencana pencapaian streak 90 hari berturut-turut check-in di RuangPijar.",
    image: "https://ruangpijar.vercel.app/maskot-pijar/Streak.webp",
    attributes: [
      { trait_type: "Tier", value: "Streak 90" },
      { trait_type: "Streak Length (days)", value: 90 },
    ],
  },
] as const;

export type BadgeTierInfo = (typeof BADGE_TIERS)[number];

export function tierMetadataFor(tier: number): BadgeTierInfo | undefined {
  return BADGE_TIERS.find((t) => t.tier === tier);
}
