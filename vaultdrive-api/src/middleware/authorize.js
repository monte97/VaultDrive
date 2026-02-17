import { check } from '../services/openfga.js';

/**
 * Authorization middleware factory.
 * Creates middleware that checks if the authenticated user has the given
 * relation on the specified object type. The object ID is extracted from
 * req.params using objectIdParam.
 *
 * @param {string} relation - The relation to check (e.g., "can_view", "can_edit")
 * @param {string} objectType - The OpenFGA type (e.g., "document", "folder", "org")
 * @param {string} objectIdParam - The req.params key containing the object ID
 */
export default function authorize(relation, objectType, objectIdParam) {
  return async (req, res, next) => {
    const userId = req.user?.sub;
    if (!userId) {
      return res.status(401).json({ error: 'Not authenticated' });
    }

    const objectId = req.params[objectIdParam];
    if (!objectId) {
      return res.status(400).json({ error: `Missing parameter: ${objectIdParam}` });
    }

    try {
      const allowed = await checkRelation(userId, relation, objectType, objectId);
      if (!allowed) {
        return res.status(403).json({ error: 'Forbidden' });
      }
      next();
    } catch (err) {
      console.error('[authorize] Check failed:', err.message);
      return res.status(500).json({ error: 'Authorization check failed' });
    }
  };
}

/**
 * Helper function to check a relation. Can be used directly in route handlers.
 *
 * @param {string} userId - The user's sub claim
 * @param {string} relation - The relation to check
 * @param {string} objectType - The OpenFGA type
 * @param {string} objectId - The object ID
 * @returns {Promise<boolean>}
 */
export async function checkRelation(userId, relation, objectType, objectId) {
  const result = await check(`user:${userId}`, relation, `${objectType}:${objectId}`);
  return result;
}
