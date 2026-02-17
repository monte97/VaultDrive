import { check } from '../services/openfga.js';
import { getFieldClassifications } from '../db/queries.js';

let classificationCache = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60000;

async function loadClassifications(resourceType) {
  const now = Date.now();
  if (classificationCache && (now - cacheTimestamp) < CACHE_TTL_MS) {
    return classificationCache;
  }

  const rows = await getFieldClassifications(resourceType);
  const map = {};
  for (const row of rows) {
    map[row.field_name] = row.access_level;
  }

  classificationCache = map;
  cacheTimestamp = now;
  return map;
}

/**
 * Determine the user's maximum access level on a document by checking
 * relations in order: owner (3), editor (2), viewer (1), else 0.
 */
async function determineAccessLevel(userId, documentId) {
  const user = `user:${userId}`;
  const object = `document:${documentId}`;

  const isOwner = await check(user, 'owner', object);
  if (isOwner) return 3;

  const canEdit = await check(user, 'can_edit', object);
  if (canEdit) return 2;

  const canView = await check(user, 'can_view', object);
  if (canView) return 1;

  return 0;
}

/**
 * Apply data masking to a document object based on the user's access level.
 * Removes fields whose classification level exceeds the user's level.
 */
function maskDocument(doc, accessLevel, classifications) {
  const masked = {};
  for (const [key, value] of Object.entries(doc)) {
    const requiredLevel = classifications[key];
    // If the field has no classification, treat it as public (level 0)
    if (requiredLevel === undefined || accessLevel >= requiredLevel) {
      masked[key] = value;
    }
  }
  masked._access_level = accessLevel;
  return masked;
}

/**
 * Middleware that applies data masking to a single document response.
 * Must be called after the route handler has set res.locals.document.
 * The route handler should call this function and send the result.
 */
export async function applyDataMasking(userId, document) {
  const classifications = await loadClassifications('document');
  const accessLevel = await determineAccessLevel(userId, document.id);
  return maskDocument(document, accessLevel, classifications);
}

/**
 * Middleware that applies data masking to an array of documents.
 * Useful for list endpoints.
 */
export async function applyDataMaskingBatch(userId, documents) {
  const classifications = await loadClassifications('document');
  const results = [];

  for (const doc of documents) {
    const accessLevel = await determineAccessLevel(userId, doc.id);
    results.push(maskDocument(doc, accessLevel, classifications));
  }

  return results;
}

export default applyDataMasking;
