// app/api/badge-metadata/[id]/route.ts
// Public — called by any wallet/explorer resolving AchievementBadge's
// ERC-1155 `uri()`, never by this app's own client. No auth guard, no
// connectDB(): there's no DB/chain state to read, so there's nothing here
// that handleApiError's Mongoose-specific branches would ever catch.

import { tierMetadataFor } from "@/lib/achievement-labels";
import { jsonError } from "@/lib/http";

type RouteParams = { params: Promise<{ id: string }> };

const HEX_ID_PATTERN = /^[0-9a-f]{64}$/i;
const DECIMAL_ID_PATTERN = /^\d+$/;

/**
 * Per ERC-1155, the on-chain `uri()` template's `{id}` is substituted by the
 * caller (wallet/explorer) with a lowercase hex id, no `0x`, padded to 64
 * chars — so a real request here looks like
 * `/api/badge-metadata/0000...0001.json`, not `/1.json`. Also accepts plain
 * decimal for convenience (manual testing, simpler alternate clients).
 */
function parseTier(rawId: string): number | null {
  const stripped = rawId.replace(/\.json$/i, "");

  if (HEX_ID_PATTERN.test(stripped)) {
    return Number(BigInt(`0x${stripped}`));
  }
  if (DECIMAL_ID_PATTERN.test(stripped)) {
    return Number(stripped);
  }
  return null;
}

export async function GET(_request: Request, { params }: RouteParams) {
  const { id } = await params;
  const tier = parseTier(id);
  const metadata = tier === null ? undefined : tierMetadataFor(tier);

  if (!metadata) return jsonError("Badge metadata not found", 404);

  return Response.json(
    {
      name: metadata.name,
      description: metadata.description,
      image: metadata.image,
      attributes: metadata.attributes,
    },
    { headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
