// app/api/achievements/route.ts
// Purely Mongo — no chain calls. Eligibility is computed live from
// currentStreak rather than pre-stored (see models/Achievement.ts), so
// there's nothing here that can drift out of sync with the streak logic.
import { BADGE_TIERS } from "@/lib/achievement-labels";
import { handleApiError, jsonError } from "@/lib/http";
import { connectDB } from "@/lib/mongodb";
import { getCurrentUserId } from "@/lib/session";
import { AchievementModel } from "@/models/Achievement";
import { UserModel } from "@/models/User";

export async function GET() {
  const userId = await getCurrentUserId();
  if (!userId) return jsonError("Unauthorized", 401);

  try {
    await connectDB();
    const user = await UserModel.findById(userId).lean();
    if (!user) return jsonError("User not found", 404);

    const claimed = await AchievementModel.find({ userId }).lean();
    const claimedByTier = new Map(claimed.map((item) => [item.tier, item]));

    const tiers = BADGE_TIERS.map((tierInfo) => {
      const achievement = claimedByTier.get(tierInfo.tier);
      const status = achievement
        ? "claimed"
        : user.currentStreak >= tierInfo.threshold
          ? "eligible"
          : "locked";

      return {
        tier: tierInfo.tier,
        key: tierInfo.key,
        label: tierInfo.label,
        threshold: tierInfo.threshold,
        status,
        earnedAt: achievement?.earnedAt ?? null,
        txHash: achievement?.txHash ?? null,
      };
    });

    return Response.json({ currentStreak: user.currentStreak, tiers });
  } catch (error) {
    return handleApiError(error);
  }
}
