import { listObjects } from './openfga.js';
import { getDocumentsByIds, getFoldersByIds } from '../db/queries.js';

/**
 * Build a filtered document query using ListObjects from OpenFGA.
 *
 * Fast path: when the user has a direct tuple relationship (e.g., owner, editor),
 * we get the list of IDs from OpenFGA and build a WHERE IN clause.
 *
 * Slow path: for computed relations (can_view, can_edit), we call ListObjects
 * which resolves the full graph, then filter by the returned IDs.
 *
 * In both cases the result is a list of document IDs the user can access,
 * which is then used to query PostgreSQL.
 *
 * @param {string} userId - The user's Keycloak sub (UUID)
 * @param {string} orgId - The org UUID (used for SQL filtering)
 * @param {string} relation - The relation to check ("can_view" or "can_edit")
 * @returns {Promise<object[]>} - Filtered documents from PostgreSQL
 */
export async function buildDocumentQuery(userId, orgId, relation) {
  const user = `user:${userId}`;

  // Get all document IDs the user has the requested relation on
  const documentIds = await listObjects(user, relation, 'document');

  if (!documentIds.length) {
    return [];
  }

  // Fetch from PostgreSQL, filtered by org
  const allDocs = await getDocumentsByIds(documentIds);

  // Further filter by org in application layer (belt and suspenders)
  return allDocs.filter(doc => doc.org_id === orgId || doc.org_id.toString() === orgId);
}

/**
 * Build a filtered folder query using ListObjects from OpenFGA.
 *
 * @param {string} userId - The user's Keycloak sub (UUID)
 * @param {string} orgId - The org UUID
 * @param {string} relation - The relation to check ("can_view" or "can_edit")
 * @returns {Promise<object[]>} - Filtered folders from PostgreSQL
 */
export async function buildFolderQuery(userId, orgId, relation) {
  const user = `user:${userId}`;

  const folderIds = await listObjects(user, relation, 'folder');

  if (!folderIds.length) {
    return [];
  }

  const allFolders = await getFoldersByIds(folderIds);

  return allFolders.filter(f => f.org_id === orgId || f.org_id.toString() === orgId);
}
