// app/api/achievements/claim/route.ts
// The one route that touches the chain's write path. Backend-relayer-mints-
// on-click (see docs/nft-achievement-plan-bnb.md §4) — the user never signs
// or pays gas for the mint itself, only for the earlier wallet-link message.
import { bscTestnet } from "viem/chains";
import { tierMetadataFor } from "@/lib/achievement-labels";
import {
  ACHIEVEMENT_BADGE_ABI,
  ACHIEVEMENT_BADGE_ADDRESS,
} from "@/lib/contracts/achievement-badge";
import { getRelayerWalletClient, publicClient } from "@/lib/contracts/clients";
import { handleApiError, jsonError } from "@/lib/http";
import { connectDB } from "@/lib/mongodb";
import { getCurrentUserId } from "@/lib/session";
import { AchievementModel } from "@/models/Achievement";
import { UserModel } from "@/models/User";

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

export async function POST(request: Request) {
  const userId = await getCurrentUserId();
  if (!userId) return jsonError("Unauthorized", 401);

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return jsonError("Invalid JSON body", 400);
  }

  // The contract itself accepts any uint256 tier (see
  // lib/contracts/achievement-badge.ts) — validating it's one of the 3 real
  // tiers is explicitly this backend's job, per HANDOFF_NEXTJS.md §4.1.
  const tier = Number(body.tier);
  const tierInfo = tierMetadataFor(tier);
  if (!tierInfo) return jsonError("Tier tidak dikenali", 400);

  try {
    await connectDB();
    const user = await UserModel.findById(userId).lean();
    if (!user) return jsonError("User not found", 404);

    if (!user.evmWalletAddress) {
      return jsonError("Hubungkan wallet dulu sebelum klaim badge", 400);
    }
    if (user.currentStreak < tierInfo.threshold) {
      return jsonError(`Streak belum menembus ${tierInfo.threshold} hari`, 400);
    }
    if (await AchievementModel.exists({ userId, tier })) {
      return jsonError("Tier ini sudah diklaim", 409);
    }

    const walletAddress = user.evmWalletAddress as `0x${string}`;

    // Self-heal: if the badge already exists on-chain (e.g. a prior mint
    // succeeded but the Mongo write after it failed), don't call mint again
    // — it would just revert ("Achievement: already claimed"). Record the
    // claim with no fresh txHash instead.
    const existingBalance = await publicClient.readContract({
      address: ACHIEVEMENT_BADGE_ADDRESS,
      abi: ACHIEVEMENT_BADGE_ABI,
      functionName: "balanceOf",
      args: [walletAddress, BigInt(tier)],
    });

    let txHash: string | null = null;
    if (existingBalance === BigInt(0)) {
      const relayer = getRelayerWalletClient();
      // Set gas price explicitly rather than trusting default estimation —
      // the contract team's own deploy tx failed on this testnet RPC's
      // default gas price estimate (HANDOFF_NEXTJS.md §9).
      const gasPrice = await publicClient.getGasPrice();

      const hash = await relayer.writeContract({
        address: ACHIEVEMENT_BADGE_ADDRESS,
        abi: ACHIEVEMENT_BADGE_ABI,
        functionName: "mint",
        args: [walletAddress, BigInt(tier)],
        account: relayer.account,
        chain: bscTestnet,
        gasPrice,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      txHash = hash;
    }

    const achievement = await AchievementModel.create({
      userId,
      tier,
      streakAtEarn: user.currentStreak,
      txHash,
    });

    return Response.json(achievement.toObject(), { status: 201 });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return jsonError("Tier ini sudah diklaim", 409);
    }
    return handleApiError(error);
  }
}
