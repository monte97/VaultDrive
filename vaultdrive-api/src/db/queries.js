import pg from 'pg';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import config from '../config.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

const pool = new pg.Pool({
  connectionString: config.database.url,
});

export async function initDb() {
  const schema = readFileSync(join(__dirname, 'schema.sql'), 'utf-8');
  await pool.query(schema);
}

// --- Orgs ---

export async function getOrgs() {
  const { rows } = await pool.query('SELECT * FROM orgs ORDER BY created_at');
  return rows;
}

export async function getOrgById(id) {
  const { rows } = await pool.query('SELECT * FROM orgs WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function createOrg(name) {
  const { rows } = await pool.query(
    'INSERT INTO orgs (name) VALUES ($1) RETURNING *',
    [name]
  );
  return rows[0];
}

// --- Folders ---

export async function getFolders(orgId, parentId) {
  if (parentId) {
    const { rows } = await pool.query(
      'SELECT * FROM folders WHERE org_id = $1 AND parent_id = $2 ORDER BY created_at',
      [orgId, parentId]
    );
    return rows;
  }
  const { rows } = await pool.query(
    'SELECT * FROM folders WHERE org_id = $1 ORDER BY created_at',
    [orgId]
  );
  return rows;
}

export async function getFolderById(id) {
  const { rows } = await pool.query('SELECT * FROM folders WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function createFolder(name, orgId, parentId, createdBy) {
  const { rows } = await pool.query(
    'INSERT INTO folders (name, org_id, parent_id, created_by) VALUES ($1, $2, $3, $4) RETURNING *',
    [name, orgId, parentId || null, createdBy]
  );
  return rows[0];
}

export async function getFoldersByIds(ids) {
  if (!ids.length) return [];
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');
  const { rows } = await pool.query(
    `SELECT * FROM folders WHERE id IN (${placeholders}) ORDER BY created_at`,
    ids
  );
  return rows;
}

// --- Documents ---

export async function getDocuments(orgId) {
  const { rows } = await pool.query(
    'SELECT * FROM documents WHERE org_id = $1 ORDER BY created_at DESC',
    [orgId]
  );
  return rows;
}

export async function getDocumentsByIds(ids) {
  if (!ids.length) return [];
  const placeholders = ids.map((_, i) => `$${i + 1}`).join(', ');
  const { rows } = await pool.query(
    `SELECT * FROM documents WHERE id IN (${placeholders}) ORDER BY created_at DESC`,
    ids
  );
  return rows;
}

export async function getDocumentById(id) {
  const { rows } = await pool.query('SELECT * FROM documents WHERE id = $1', [id]);
  return rows[0] || null;
}

export async function createDocument(title, content, orgId, folderId, createdBy, ownerId) {
  const { rows } = await pool.query(
    `INSERT INTO documents (title, content, org_id, folder_id, created_by, owner_id)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [title, content, orgId, folderId, createdBy, ownerId]
  );
  return rows[0];
}

export async function updateDocument(id, fields) {
  const allowed = ['title', 'content', 'tags', 'internal_notes', 'sharing_settings', 'version_history', 'storage_quota'];
  const updates = [];
  const values = [];
  let paramIndex = 1;

  for (const [key, value] of Object.entries(fields)) {
    if (allowed.includes(key)) {
      updates.push(`${key} = $${paramIndex}`);
      values.push(key === 'tags' ? value : (typeof value === 'object' ? JSON.stringify(value) : value));
      paramIndex++;
    }
  }

  if (!updates.length) return null;

  updates.push(`updated_at = NOW()`);
  values.push(id);

  const { rows } = await pool.query(
    `UPDATE documents SET ${updates.join(', ')} WHERE id = $${paramIndex} RETURNING *`,
    values
  );
  return rows[0] || null;
}

// --- Field Classifications ---

export async function getFieldClassifications(resourceType) {
  const { rows } = await pool.query(
    'SELECT * FROM field_classifications WHERE resource_type = $1 ORDER BY access_level, field_name',
    [resourceType]
  );
  return rows;
}

export async function addFieldClassification(resourceType, fieldName, accessLevel, description) {
  const { rows } = await pool.query(
    `INSERT INTO field_classifications (resource_type, field_name, access_level, description)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (resource_type, field_name) DO UPDATE SET access_level = $3, description = $4
     RETURNING *`,
    [resourceType, fieldName, accessLevel, description || '']
  );
  return rows[0];
}

export default pool;
