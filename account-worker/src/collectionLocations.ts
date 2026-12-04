import { COLLECTION_LOCATION_TYPES, type CollectionLocation } from "@gatcg/shared";
import type { AuthUser, Env } from "./auth";
import { assertAllowedText } from "./content-policy";
import { ApiError, badRequest } from "./errors";

export async function listCollectionLocations(env: Env, user: AuthUser) {
  const { results } = await env.ACCOUNT_DB.prepare(
    "SELECT id, name, kind FROM collection_locations WHERE user_id = ? ORDER BY name COLLATE NOCASE, id",
  ).bind(user.id).all<CollectionLocation>();
  return results;
}

export async function createCollectionLocation(env: Env, user: AuthUser, value: unknown): Promise<CollectionLocation> {
  const input = value as Partial<CollectionLocation> | null;
  const name = typeof input?.name === "string" ? input.name.normalize("NFKC").trim() : "";
  if (!name || name.length > 60 || /[\u0000-\u001f\u007f]/.test(name)) throw badRequest("Enter a location name of 1–60 characters");
  assertAllowedText(name, "Location name");
  const kind = input?.kind;
  const id = input?.id;
  if (!kind || !COLLECTION_LOCATION_TYPES.includes(kind)) throw badRequest("Choose a deck, box, or binder");
  if (typeof id !== "string" || !/^storage:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id)) throw badRequest("Invalid location ID");

  const location = await env.ACCOUNT_DB.prepare(`
    INSERT INTO collection_locations (user_id, id, name, kind) VALUES (?, ?, ?, ?)
    ON CONFLICT (user_id, id) DO UPDATE SET name = excluded.name
    WHERE name = excluded.name AND kind = excluded.kind
    RETURNING id, name, kind
  `).bind(user.id, id, name, kind).first<CollectionLocation>();
  if (!location) throw new ApiError("This location ID is already in use.", 409, "location_conflict");
  return location;
}
