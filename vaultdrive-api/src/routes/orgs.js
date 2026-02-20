import { Router } from 'express';
import authenticate from '../middleware/authenticate.js';
import { getOrgs, createOrg } from '../db/queries.js';
import { listObjects, writeTuples } from '../services/openfga.js';

const router = Router();

/**
 * GET /api/orgs
 * List organizations the current user has access to.
 * Uses OpenFGA ListObjects to filter by membership.
 */
router.get('/', authenticate, async (req, res, next) => {
  try {
    const userId = req.user.sub;
    const orgIds = await listObjects(`user:${userId}`, 'member', 'org');

    if (!orgIds.length) {
      return res.json([]);
    }

    const allOrgs = await getOrgs();
    const filtered = allOrgs.filter(org => orgIds.includes(org.name) || orgIds.includes(org.id));

    res.json(filtered);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/orgs
 * Create a new organization. The creator becomes admin.
 */
router.post('/', authenticate, async (req, res, next) => {
  try {
    const { name } = req.body;

    if (!name) {
      return res.status(400).json({ error: 'Missing org name' });
    }

    const org = await createOrg(name);

    // Write admin tuple for the creator
    await writeTuples([
      {
        user: `user:${req.user.sub}`,
        relation: 'admin',
        object: `org:${org.name}`,
      },
    ]);

    res.status(201).json(org);
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ error: 'Organization already exists' });
    }
    next(err);
  }
});

export default router;
