// models/Achievement.ts
// One doc per tier the user has actually claimed on-chain — never a row for
// "eligible but not claimed". Eligibility is computed live from
// User.currentStreak (see app/api/achievements/route.ts) instead of being
// pre-written here, so there's only one write path (a successful mint) to
// keep in sync, not two.
import { type InferSchemaType, model, models, Schema } from "mongoose";

const achievementSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    // Mirrors the on-chain ERC-1155 tokenId (STREAK_7=1/STREAK_30=2/
    // STREAK_90=3, see lib/contracts/achievement-badge.ts) directly rather
    // than a parallel string enum — this doc only ever exists once mint()
    // has actually succeeded, so "tier" here IS the tokenId.
    tier: {
      type: Number,
      enum: [1, 2, 3],
      required: true,
    },

    // Snapshot at claim time — currentStreak keeps changing (can even reset
    // to 0 after a lapse) after the badge is earned, so this can't be
    // re-derived later from the User doc.
    streakAtEarn: {
      type: Number,
      required: true,
    },

    earnedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },

    // Null only for the self-heal path in the claim route (balance already
    // existed on-chain with no local record) where no fresh tx was sent.
    txHash: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

// Second line of defense against double-mint races, mirroring the on-chain
// `balanceOf(to, tier) != 0` guard in AchievementBadge.mint (see
// docs/nft-achievement-plan-bnb.md §4).
achievementSchema.index({ userId: 1, tier: 1 }, { unique: true });

export type Achievement = InferSchemaType<typeof achievementSchema>;

export const AchievementModel =
  models.Achievement || model("Achievement", achievementSchema);
