// app/api/wallet/nonce/route.ts
import { handleApiError, jsonError } from "@/lib/http";
import { connectDB } from "@/lib/mongodb";
import { getCurrentUserId } from "@/lib/session";
import {
  buildWalletLinkMessage,
  WALLET_NONCE_TTL_MS,
} from "@/lib/wallet-nonce";
import { UserModel } from "@/models/User";

export async function POST() {
  const userId = await getCurrentUserId();
  if (!userId) return jsonError("Unauthorized", 401);

  try {
    await connectDB();
    const user = await UserModel.findById(userId);
    if (!user) return jsonError("User not found", 404);

    if (user.evmWalletAddress) {
      return jsonError("Wallet sudah terhubung", 409);
    }

    const nonce = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + WALLET_NONCE_TTL_MS);

    user.walletLinkNonce = nonce;
    user.walletLinkNonceExpiresAt = expiresAt;
    await user.save();

    return Response.json({
      message: buildWalletLinkMessage({ userId, nonce, expiresAt }),
      expiresAt,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
