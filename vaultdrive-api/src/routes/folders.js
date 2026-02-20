import { Router } from 'express';
import authenticate from '../middleware/authenticate.js';
import { createFolder, getOrgById } from '../db/queries.js';
import { writeTuples } from '../services/openfga.js';
import { checkRelation } from '../middleware/authorize.js';
import { buildFolderQuery } from '../services/query-builder.js';

const router = Router();

/**
 * GET /api/orgs/:orgId/folders
 * List folders the user can view in this organization.
 * Uses ListObjects + fast path query builder.
 */
router.get('/:orgId/folders', authenticate, async (req, res, next) => {
  try {
    const { orgId } = req.params;
    const userId = req.user.sub;

    const org = await getOrgById(orgId);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const folders = await buildFolderQuery(userId, orgId, 'can_view');
    res.json(folders);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/orgs/:orgId/folders
 * Create a new folder. Requires editor or admin on the org (for root folders)
 * or can_edit on the parent folder (for subfolders).
 */
router.post('/:orgId/folders', authenticate, async (req, res, next) => {
  try {
    const { orgId } = req.params;
    const { name, parent_id } = req.body;
    const userId = req.user.sub;

    if (!name) {
      return res.status(400).json({ error: 'Missing folder name' });
    }

    const org = await getOrgById(orgId);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    // Check permissions
    if (parent_id) {
      const canEditParent = await checkRelation(userId, 'can_edit', 'folder', parent_id);
      if (!canEditParent) {
        return res.status(403).json({ error: 'Forbidden: cannot edit parent folder' });
      }
    } else {
      // For root-level folders, check admin on org (org type only has admin and member)
      const isAdmin = await checkRelation(userId, 'admin', 'org', org.name);
      if (!isAdmin) {
        return res.status(403).json({ error: 'Forbidden: need admin on org to create root folders' });
      }
    }

    const folder = await createFolder(name, orgId, parent_id, req.user.username);

    // Write OpenFGA tuples
    const tuples = [
      { user: `org:${org.name}`, relation: 'org', object: `folder:${folder.id}` },
      { user: `user:${userId}`, relation: 'owner', object: `folder:${folder.id}` },
    ];

    if (parent_id) {
      tuples.push({
        user: `folder:${parent_id}`,
        relation: 'parent',
        object: `folder:${folder.id}`,
      });
    }

    await writeTuples(tuples);

    res.status(201).json(folder);
  } catch (err) {
    next(err);
  }
});

export default router;
