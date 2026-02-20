import { Router } from 'express';
import authenticate from '../middleware/authenticate.js';
import {
  getDocumentById,
  createDocument,
  updateDocument,
  getOrgById,
  getFolderById,
} from '../db/queries.js';
import { writeTuples } from '../services/openfga.js';
import { checkRelation } from '../middleware/authorize.js';
import { buildDocumentQuery } from '../services/query-builder.js';
import { applyDataMasking, applyDataMaskingBatch } from '../middleware/data-masking.js';

const router = Router();

/**
 * GET /api/orgs/:orgId/documents
 * List documents the user can view in this organization.
 * Uses ListObjects + WHERE builder for efficient filtering.
 */
router.get('/:orgId/documents', authenticate, async (req, res, next) => {
  try {
    const { orgId } = req.params;
    const userId = req.user.sub;

    const org = await getOrgById(orgId);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const documents = await buildDocumentQuery(userId, orgId, 'can_view');
    const masked = await applyDataMaskingBatch(userId, documents);
    res.json(masked);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/orgs/:orgId/folders/:folderId/documents
 * Create a new document inside a folder.
 * Requires can_edit on the folder.
 */
router.post('/:orgId/folders/:folderId/documents', authenticate, async (req, res, next) => {
  try {
    const { orgId, folderId } = req.params;
    const { title, content } = req.body;
    const userId = req.user.sub;

    if (!title) {
      return res.status(400).json({ error: 'Missing document title' });
    }

    const org = await getOrgById(orgId);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const folder = await getFolderById(folderId);
    if (!folder || folder.org_id !== orgId) {
      return res.status(404).json({ error: 'Folder not found in this organization' });
    }

    // Check can_edit on the folder
    const canEdit = await checkRelation(userId, 'can_edit', 'folder', folderId);
    if (!canEdit) {
      return res.status(403).json({ error: 'Forbidden: cannot edit this folder' });
    }

    const doc = await createDocument(
      title,
      content || '',
      orgId,
      folderId,
      req.user.username,
      userId
    );

    // Write OpenFGA tuples
    await writeTuples([
      { user: `org:${org.name}`, relation: 'org', object: `document:${doc.id}` },
      { user: `user:${userId}`, relation: 'owner', object: `document:${doc.id}` },
      { user: `folder:${folderId}`, relation: 'parent', object: `document:${doc.id}` },
    ]);

    res.status(201).json(doc);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/orgs/:orgId/documents/:docId
 * Get a single document. Requires can_view.
 * Response is filtered through data masking based on user's relation.
 */
router.get('/:orgId/documents/:docId', authenticate, async (req, res, next) => {
  try {
    const { orgId, docId } = req.params;
    const userId = req.user.sub;

    const doc = await getDocumentById(docId);
    if (!doc || doc.org_id !== orgId) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Check can_view
    const canView = await checkRelation(userId, 'can_view', 'document', docId);
    if (!canView) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    // Apply data masking based on user's relation level
    const masked = await applyDataMasking(userId, doc);
    res.json(masked);
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/orgs/:orgId/documents/:docId
 * Update a document. Requires can_edit.
 */
router.put('/:orgId/documents/:docId', authenticate, async (req, res, next) => {
  try {
    const { orgId, docId } = req.params;
    const userId = req.user.sub;

    const doc = await getDocumentById(docId);
    if (!doc || doc.org_id !== orgId) {
      return res.status(404).json({ error: 'Document not found' });
    }

    // Check can_edit
    const canEdit = await checkRelation(userId, 'can_edit', 'document', docId);
    if (!canEdit) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const updated = await updateDocument(docId, req.body);
    if (!updated) {
      return res.status(400).json({ error: 'No valid fields to update' });
    }

    res.json(updated);
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/orgs/:orgId/folders/:folderId/share
 * Share a folder with a user. Requires owner or admin on the folder/org.
 * Body: { user_id, relation: "viewer" | "editor" }
 */
router.post('/:orgId/folders/:folderId/share', authenticate, async (req, res, next) => {
  try {
    const { orgId, folderId } = req.params;
    const { user_id, relation } = req.body;
    const userId = req.user.sub;

    if (!user_id || !relation) {
      return res.status(400).json({ error: 'Missing user_id or relation' });
    }

    if (!['viewer', 'editor'].includes(relation)) {
      return res.status(400).json({ error: 'Relation must be "viewer" or "editor"' });
    }

    const org = await getOrgById(orgId);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    const folder = await getFolderById(folderId);
    if (!folder || folder.org_id !== orgId) {
      return res.status(404).json({ error: 'Folder not found in this organization' });
    }

    // Check owner on folder or admin on org
    const isOwner = await checkRelation(userId, 'owner', 'folder', folderId);
    const isAdmin = await checkRelation(userId, 'admin', 'org', org.name);
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ error: 'Forbidden: need owner on folder or admin on org' });
    }

    await writeTuples([
      { user: `user:${user_id}`, relation, object: `folder:${folderId}` },
    ]);

    res.json({ message: `Granted ${relation} on folder to user ${user_id}` });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/orgs/:orgId/members
 * Add a member to an organization. Requires admin on the org.
 * Body: { user_id, relation: "member" | "admin" }
 */
router.post('/:orgId/members', authenticate, async (req, res, next) => {
  try {
    const { orgId } = req.params;
    const { user_id, relation } = req.body;
    const userId = req.user.sub;

    if (!user_id || !relation) {
      return res.status(400).json({ error: 'Missing user_id or relation' });
    }

    if (!['member', 'admin'].includes(relation)) {
      return res.status(400).json({ error: 'Relation must be "member" or "admin"' });
    }

    const org = await getOrgById(orgId);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    // Check admin on org
    const isAdmin = await checkRelation(userId, 'admin', 'org', org.name);
    if (!isAdmin) {
      return res.status(403).json({ error: 'Forbidden: need admin on org' });
    }

    await writeTuples([
      { user: `user:${user_id}`, relation, object: `org:${org.name}` },
    ]);

    res.json({ message: `Granted ${relation} on org ${org.name} to user ${user_id}` });
  } catch (err) {
    next(err);
  }
});

export default router;
