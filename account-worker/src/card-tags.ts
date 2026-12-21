import { isAdmin } from "./admin-workspace";
import { CATALOG_CARD_ID_PATTERN } from "@gatcg/shared";
import { publishedSpoilerTargets } from "./spoiler-catalog";
import { assertAllowedText } from "./content-policy";
import { directoryAliases, resolveTag, type TagDirectory, canonicalCardTag, cardTagKey, cardTagCategory, type CardTagsData, type TagOverride, type TagProposal, type TagProposalInput, type TagProposalList } from "@gatcg/shared";
import type { AuthUser, Env } from "./auth";
import { ApiError, badRequest } from "./errors";
import { assetJson } from "./assets";

export async function readDirectory(env: Env): Promise<TagDirectory> {
  const row = await env.ACCOUNT_DB.prepare("SELECT settings FROM art_tag_directory ORDER BY revision DESC LIMIT 1").first<{ settings: string }>();
  if (!row) throw new ApiError("Tag settings unavailable", 503, "directory_missing");
  return JSON.parse(row.settings);
}

export function parseTagProposal(value: unknown): TagProposalInput {
  if (!value || typeof value !== "object") throw badRequest("Invalid tag proposal");
  const input = value as Record<string, unknown>;
  if (typeof input.id !== "string" || !/^[a-f0-9-]{36}$/.test(input.id)) throw badRequest("Invalid proposal ID");
  if (typeof input.tag !== "string" || !input.tag.trim() || input.tag.length > 100) throw badRequest("Enter a tag");
  if (input.action !== "add" && input.action !== "remove") throw badRequest("Invalid tag action");
  if (typeof input.reason !== "string" || input.reason.length > 1000) throw badRequest("Invalid reason");
  const reason = input.reason.trim();
  if ((input.action === "remove" || reason) && reason.length < 3) throw badRequest("Explain the suggestion in 3–1,000 characters");
  assertAllowedText(input.tag, "Tag");
  assertAllowedText(input.reason, "Tag explanation");
  if (!Array.isArray(input.targets) || !input.targets.length || input.targets.length > 50) throw badRequest("Select 1–50 cards or printings");
  const targets = input.targets.map((row: unknown) => {
    if (!row || typeof row !== "object") throw badRequest("Invalid target");
    const target = row as Record<string, unknown>;
    if (typeof target.cardUuid !== "string" || !CATALOG_CARD_ID_PATTERN.test(target.cardUuid)) throw badRequest("Invalid card ID");
    if (target.editionUuid !== null && (typeof target.editionUuid !== "string" || !/^[a-zA-Z0-9-]{1,80}$/.test(target.editionUuid))) throw badRequest("Invalid printing ID");
    if ((cardTagCategory(input.tag as string) === "Gameplay") !== (target.editionUuid === null)) throw badRequest("Gameplay tags apply to cards; other tags require a printing");
    return { cardUuid: target.cardUuid, editionUuid: target.editionUuid as string | null };
  }).sort((a, b) => `${a.cardUuid}:${a.editionUuid}`.localeCompare(`${b.cardUuid}:${b.editionUuid}`));
  if (new Set(targets.map(row => `${row.cardUuid}:${row.editionUuid}`)).size !== targets.length) throw badRequest("Duplicate targets");
  return { id: input.id, tag: canonicalCardTag(input.tag), action: input.action, targets, reason };
}

export async function canReviewTags(env: Env, user: AuthUser): Promise<boolean> {
  const row = await env.ACCOUNT_DB.prepare("SELECT community_role FROM users WHERE id = ?").bind(user.id).first<{ community_role: string }>();
  return row?.community_role === "moderator" || row?.community_role === "staff" || !!await env.ACCOUNT_DB.prepare("SELECT user_id FROM card_tag_reviewers WHERE user_id = ?").bind(user.id).first();
}

async function validatePublishedTargets(env: Env, inputs: TagProposalInput[]): Promise<string[]> {
  let catalog: { cards: { uuid: string; editions: { uuid: string }[] }[] }; let tags: CardTagsData;
  try {
    [catalog, tags] = await Promise.all([assetJson<typeof catalog>(env, "/data/community/card-tag-targets.json"), assetJson<CardTagsData>(env, "/data/community/card-tags.json")]);
  } catch (error) {
    console.error("Tag validation asset fetch failed", error instanceof Error ? error.message : "Unknown error");
    throw new ApiError("Card and tag validation is temporarily unavailable. Your draft can be retried.", 503, "tag_catalog_unavailable"); }
  const aliases = directoryAliases(await readDirectory(env));
  const localTags = await env.ACCOUNT_DB.prepare("SELECT DISTINCT tag FROM card_tag_overrides WHERE action = 'add'").all<{ tag: string }>();
  const spoilers = inputs.some(input => input.targets.some(target => target.cardUuid.startsWith("preview:"))) ? await publishedSpoilerTargets(env) : [];
  const cards = new Map([...catalog.cards, ...spoilers].map(card => [card.uuid, card]));
  return inputs.map(input => {
    const key = cardTagKey(resolveTag(input.tag, aliases));
    const published = tags.tags.find(tag => cardTagKey(tag.name) === key);
    const local = localTags.results.find(row => cardTagKey(row.tag) === key);
    if (!published && !local) {
      if (input.action === "remove") throw badRequest("Choose an existing published tag to remove");
      if (!input.reason) throw badRequest("Add a reason for the new tag");
    }
    for (const target of input.targets) {
      const card = cards.get(target.cardUuid);
      if (!card || (target.editionUuid && !card.editions.some(edition => edition.uuid === target.editionUuid))) throw badRequest("A selected card or printing is no longer available");
    }
    return published ? canonicalCardTag(published.name) : local ? canonicalCardTag(local.tag) : key;
  });
}

interface Row { id: string; user_id: string | null; payload: string; status: TagProposal["status"]; created_at: string; reviewed_at: string | null }
const proposal = (row: Row): TagProposal => ({ ...JSON.parse(row.payload) as TagProposalInput, status: row.status, createdAt: row.created_at, reviewedAt: row.reviewed_at });

export async function submitTagProposal(env: Env, user: AuthUser, value: unknown): Promise<TagProposal> {
  return (await saveProposals(env, user, [parseTagProposal(value)]))[0];
}

export async function submitArtworkTags(env: Env, user: AuthUser, changes: unknown[]): Promise<TagProposal[]> {
  if (!changes.length || changes.length > 50) throw badRequest("Select 1–50 changes");
  const inputs = changes.map(parseTagProposal);
  const { cardUuid, editionUuid } = inputs[0].targets[0];
  if (!editionUuid || inputs.some(input => input.targets.length !== 1 ||
    input.targets[0].cardUuid !== cardUuid || input.targets[0].editionUuid !== editionUuid)) {
    throw badRequest("Choose one printing");
  }
  if (new Set(inputs.map(input => input.id)).size !== inputs.length ||
      new Set(inputs.map(input => cardTagKey(input.tag))).size !== inputs.length) throw badRequest("Duplicate tag change");
  return saveProposals(env, user, inputs);
}

async function saveProposals(env: Env, user: AuthUser, inputs: TagProposalInput[]): Promise<TagProposal[]> {
  const payloads = inputs.map(input => JSON.stringify(input));
  const ids = JSON.stringify(inputs.map(input => input.id));
  const saved = async () => {
    const rows = await env.ACCOUNT_DB.prepare("SELECT * FROM card_tag_proposals WHERE id IN (SELECT value FROM json_each(?))").bind(ids).all<Row>();
    if (!rows.results.length) return null;
    return inputs.map((input, i) => {
      const row = rows.results.find(item => item.id === input.id);
      if (!row || row.user_id !== user.id || row.payload !== payloads[i]) {
        throw new ApiError("This submission ID is already in use", 409, "tag_proposal_conflict");
      }
      return proposal(row);
    });
  };
  const existing = await saved();
  if (existing) return existing;
  const names = await validatePublishedTargets(env, inputs);
  if (new Set(names.map(cardTagKey)).size !== names.length) throw badRequest("Duplicate tag change");
  const admin = await isAdmin(env, user);
  const now = new Date().toISOString();
  const token = admin ? crypto.randomUUID() : null;
  // Gate the entire insert on available capacity and unused IDs in the same statement.
  // An overlapping retry cannot insert a subset or repeat an administrator's overrides.
  const insert = env.ACCOUNT_DB.prepare(`INSERT INTO card_tag_proposals
    (id, user_id, payload, created_at, status, reviewed_at, reviewer_id, review_token)
    SELECT json_extract(value, '$.id'), ?, value, ?, ?, ?, ?, ? FROM json_each(?)
    WHERE NOT EXISTS (SELECT 1 FROM card_tag_proposals WHERE id IN (SELECT value FROM json_each(?)))
      AND (? OR (SELECT COUNT(*) FROM card_tag_proposals WHERE user_id = ? AND status = 'pending') + ? <= 100)`)
    .bind(user.id, now, admin ? "approved" : "pending", admin ? now : null, admin ? user.id : null,
      token, JSON.stringify(payloads), ids, Number(admin), user.id, inputs.length);
  await env.ACCOUNT_DB.batch([insert, ...(token ? inputs.flatMap((input, i) => overrideStatements(env, input, names[i], token)) : [])]);
  const result = await saved();
  if (!result) throw new ApiError("Pending limit reached. Wait for review or submit fewer changes.", 429, "tag_proposal_limit");
  return result;
}

export async function listTagProposals(env: Env, user: AuthUser, review: boolean, offset: number, status = ""): Promise<TagProposalList> {
  const canReview = await canReviewTags(env, user);
  if (review && !canReview) throw new ApiError("Moderator access required", 403, "tag_review_forbidden");
  if (status && (review || !["pending", "approved", "rejected"].includes(status))) throw badRequest("Invalid submission filter");
  const rows = await env.ACCOUNT_DB.prepare(`SELECT * FROM card_tag_proposals WHERE ${review ? "status = 'pending'" : "user_id = ?"}${status ? " AND status = ?" : ""} ORDER BY created_at DESC, id LIMIT 51 OFFSET ?`)
    .bind(...(review ? [] : [user.id]), ...(status ? [status] : []), offset).all<Row>();
  return { proposals: rows.results.slice(0, 50).map(proposal), canReview, nextOffset: rows.results.length > 50 ? offset + 50 : null };
}

export async function listTagOverrides(env: Env): Promise<TagOverride[]> {
  const rows = await env.ACCOUNT_DB.prepare("SELECT card_uuid AS cardUuid, NULLIF(edition_uuid, '') AS editionUuid, tag, action FROM card_tag_overrides o JOIN card_tag_proposals p ON p.id = o.proposal_id ORDER BY p.reviewed_at, p.rowid").all<TagOverride>();
  return rows.results;
}

export async function reviewTagProposal(env: Env, user: AuthUser, id: string, value: unknown): Promise<void> {
  return reviewTagProposals(env, user, { ids: [id], decision: (value as { decision?: unknown } | null)?.decision });
}

export async function reviewTagProposals(env: Env, user: AuthUser, value: unknown): Promise<void> {
  if (!await canReviewTags(env, user)) throw new ApiError("Moderator access required", 403, "tag_review_forbidden");
  if (!value || typeof value !== "object") throw badRequest("Invalid review");
  const { ids, decision } = value as Record<string, unknown>;
  if (decision !== "approved" && decision !== "rejected") throw badRequest("Choose approve or reject");
  if (!Array.isArray(ids) || !ids.length || ids.length > 50 || new Set(ids).size !== ids.length ||
      ids.some(id => typeof id !== "string" || !/^[a-f0-9-]{36}$/.test(id))) throw badRequest("Select 1–50 distinct submissions");
  const selected = JSON.stringify(ids);
  const rows = await env.ACCOUNT_DB.prepare("SELECT * FROM card_tag_proposals WHERE id IN (SELECT value FROM json_each(?))")
    .bind(selected).all<Row>();
  if (rows.results.length !== ids.length) throw new ApiError("Submission not found", 404, "tag_proposal_missing");
  const stale = () => new ApiError("A submission has already been reviewed. Refresh the queue.", 409, "tag_already_reviewed");
  if (rows.results.some(row => row.status !== "pending")) throw stale();
  const inputs = decision === "approved" ? rows.results.map(row => parseTagProposal(JSON.parse(row.payload))) : [];
  const names = inputs.length ? await validatePublishedTargets(env, inputs) : [];
  const token = crypto.randomUUID();
  // Recheck every ID inside the write transaction. Only this batch's token can publish overrides.
  const statements = [env.ACCOUNT_DB.prepare(`UPDATE card_tag_proposals
    SET status = ?, reviewed_at = ?, reviewer_id = ?, review_token = ?
    WHERE id IN (SELECT value FROM json_each(?)) AND status = 'pending'
      AND (SELECT COUNT(*) FROM card_tag_proposals WHERE status = 'pending' AND id IN (SELECT value FROM json_each(?))) = ?`)
    .bind(decision, new Date().toISOString(), user.id, token, selected, selected, ids.length)];
  const actions = new Map<string, string>();
  inputs.forEach((input, i) => {
    for (const target of input.targets) {
      const key = JSON.stringify([cardTagKey(names[i]), target.cardUuid, target.editionUuid]);
      if (actions.has(key) && actions.get(key) !== input.action) throw badRequest("Review opposing changes separately");
      actions.set(key, input.action);
    }
    statements.push(env.ACCOUNT_DB.prepare(`INSERT INTO card_tag_overrides(card_uuid, edition_uuid, tag, action, proposal_id)
      SELECT json_extract(t.value, '$.cardUuid'), COALESCE(json_extract(t.value, '$.editionUuid'), ''), ?, ?, p.id
      FROM card_tag_proposals p, json_each(p.payload, '$.targets') t WHERE p.id = ? AND p.review_token = ?
      ON CONFLICT(card_uuid, edition_uuid, tag) DO UPDATE SET action = excluded.action, proposal_id = excluded.proposal_id`)
      .bind(names[i], input.action, input.id, token));
  });
  const results = await env.ACCOUNT_DB.batch(statements);
  if (results[0].meta.changes !== ids.length) throw stale();
}

function overrideStatements(env: Env, input: TagProposalInput, tag: string, token: string) {
  return input.targets.map(target => env.ACCOUNT_DB.prepare(`INSERT INTO card_tag_overrides(card_uuid, edition_uuid, tag, action, proposal_id)
    SELECT ?, ?, ?, ?, ? FROM card_tag_proposals WHERE id = ? AND review_token = ?
    ON CONFLICT(card_uuid, edition_uuid, tag) DO UPDATE SET action = excluded.action, proposal_id = excluded.proposal_id`)
    .bind(target.cardUuid, target.editionUuid ?? "", tag, input.action, input.id, input.id, token));
}
