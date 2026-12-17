// app/api/wallet/verify/route.ts
import { isAddress } from "viem";
import { publicClient } from "@/lib/contracts/clients";
import { handleApiError, jsonError } from "@/lib/http";
import { connectDB } from "@/lib/mongodb";
import { getCurrentUserId } from "@/lib/session";
import { buildWalletLinkMessage } from "@/lib/wallet-nonce";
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

  const address = typeof body.address === "string" ? body.address : null;
  const signature = typeof body.signature === "string" ? body.signature : null;
  if (!address || !isAddress(address) || !signature) {
    return jsonError("A valid address and signature are required", 400);
  }

  try {
    await connectDB();
    const user = await UserModel.findById(userId).select(
      "+walletLinkNonce +walletLinkNonceExpiresAt",
    );
    if (!user) return jsonError("User not found", 404);

    if (!user.walletLinkNonce || !user.walletLinkNonceExpiresAt) {
      return jsonError("Minta kode verifikasi baru dulu", 400);
    }

    if (user.walletLinkNonceExpiresAt.getTime() < Date.now()) {
      user.walletLinkNonce = null;
      user.walletLinkNonceExpiresAt = null;
      await user.save();
      return jsonError("Kode verifikasi sudah kedaluwarsa", 400);
    }

    const message = buildWalletLinkMessage({
      userId,
      nonce: user.walletLinkNonce,
      expiresAt: user.walletLinkNonceExpiresAt,
    });

    const isValid = await publicClient.verifyMessage({
      address: address as `0x${string}`,
      message,
      signature: signature as `0x${string}`,
    });
    if (!isValid) return jsonError("Tanda tangan tidak valid", 401);

    const normalized = address.toLowerCase();
    if (await UserModel.exists({ evmWalletAddress: normalized })) {
      return jsonError("Wallet ini sudah terhubung ke akun lain", 409);
    }

    user.evmWalletAddress = normalized;
    user.walletLinkNonce = null;
    user.walletLinkNonceExpiresAt = null;
    await user.save();

    return Response.json({ evmWalletAddress: user.evmWalletAddress });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return jsonError("Wallet ini sudah terhubung ke akun lain", 409);
    }
    return handleApiError(error);
  }
}
