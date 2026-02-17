import { OpenFgaClient } from '@openfga/sdk';
import config from '../config.js';

let client = null;
let storeId = config.openfga.storeId;
let modelId = config.openfga.modelId;

function getClient() {
  if (!client) {
    client = new OpenFgaClient({
      apiUrl: config.openfga.apiUrl,
      storeId: storeId,
      authorizationModelId: modelId,
    });
  }
  return client;
}

function resetClient() {
  client = null;
}

/**
 * Initialize the OpenFGA store: create if needed, write the authorization model.
 * If OPENFGA_STORE_ID and OPENFGA_MODEL_ID are set in env, skip creation.
 */
export async function initStore() {
  if (storeId && modelId) {
    console.log(`[openfga] Using existing store=${storeId}, model=${modelId}`);
    getClient();
    return { storeId, modelId };
  }

  // Create a temporary client without store to list/create stores
  const tempClient = new OpenFgaClient({
    apiUrl: config.openfga.apiUrl,
  });

  // Check for existing store
  const { stores } = await tempClient.listStores();
  let store = stores.find(s => s.name === 'vaultdrive');

  if (!store) {
    const created = await tempClient.createStore({ name: 'vaultdrive' });
    store = created;
    console.log(`[openfga] Created store: ${store.id}`);
  } else {
    console.log(`[openfga] Found existing store: ${store.id}`);
  }

  storeId = store.id;

  // Write authorization model
  const storeClient = new OpenFgaClient({
    apiUrl: config.openfga.apiUrl,
    storeId,
  });

  const modelJson = {
    schema_version: '1.1',
    type_definitions: [
      { type: 'user' },
      {
        type: 'org',
        relations: {
          admin: { this: {} },
          member: {
            union: {
              child: [
                { this: {} },
                { computedUserset: { relation: 'admin' } },
              ],
            },
          },
        },
        metadata: {
          relations: {
            admin: { directly_related_user_types: [{ type: 'user' }] },
            member: { directly_related_user_types: [{ type: 'user' }] },
          },
        },
      },
      {
        type: 'folder',
        relations: {
          org: { this: {} },
          owner: { this: {} },
          editor: {
            union: {
              child: [
                { this: {} },
                { computedUserset: { relation: 'owner' } },
                { tupleToUserset: { tupleset: { relation: 'org' }, computedUserset: { relation: 'admin' } } },
              ],
            },
          },
          viewer: {
            union: {
              child: [
                { this: {} },
                { computedUserset: { relation: 'editor' } },
                { tupleToUserset: { tupleset: { relation: 'org' }, computedUserset: { relation: 'member' } } },
              ],
            },
          },
          parent: { this: {} },
          can_edit: {
            union: {
              child: [
                { computedUserset: { relation: 'editor' } },
                { tupleToUserset: { tupleset: { relation: 'parent' }, computedUserset: { relation: 'can_edit' } } },
              ],
            },
          },
          can_view: {
            union: {
              child: [
                { computedUserset: { relation: 'viewer' } },
                { tupleToUserset: { tupleset: { relation: 'parent' }, computedUserset: { relation: 'can_view' } } },
              ],
            },
          },
        },
        metadata: {
          relations: {
            org: { directly_related_user_types: [{ type: 'org' }] },
            owner: { directly_related_user_types: [{ type: 'user' }] },
            editor: { directly_related_user_types: [{ type: 'user' }] },
            viewer: { directly_related_user_types: [{ type: 'user' }] },
            parent: { directly_related_user_types: [{ type: 'folder' }] },
          },
        },
      },
      {
        type: 'document',
        relations: {
          org: { this: {} },
          owner: { this: {} },
          editor: {
            union: {
              child: [
                { this: {} },
                { computedUserset: { relation: 'owner' } },
              ],
            },
          },
          viewer: {
            union: {
              child: [
                { this: {} },
                { computedUserset: { relation: 'editor' } },
              ],
            },
          },
          parent: { this: {} },
          can_edit: {
            union: {
              child: [
                { computedUserset: { relation: 'editor' } },
                { tupleToUserset: { tupleset: { relation: 'parent' }, computedUserset: { relation: 'can_edit' } } },
              ],
            },
          },
          can_view: {
            union: {
              child: [
                { computedUserset: { relation: 'viewer' } },
                { tupleToUserset: { tupleset: { relation: 'parent' }, computedUserset: { relation: 'can_view' } } },
              ],
            },
          },
        },
        metadata: {
          relations: {
            org: { directly_related_user_types: [{ type: 'org' }] },
            owner: { directly_related_user_types: [{ type: 'user' }] },
            editor: { directly_related_user_types: [{ type: 'user' }] },
            viewer: { directly_related_user_types: [{ type: 'user' }] },
            parent: { directly_related_user_types: [{ type: 'folder' }] },
          },
        },
      },
    ],
  };

  const modelResponse = await storeClient.writeAuthorizationModel(modelJson);
  modelId = modelResponse.authorization_model_id;
  console.log(`[openfga] Authorization model written: ${modelId}`);

  resetClient();
  return { storeId, modelId };
}

/**
 * Check if a user has a relation on an object.
 * @param {string} user - e.g., "user:alice-uuid"
 * @param {string} relation - e.g., "can_view"
 * @param {string} object - e.g., "document:doc-uuid"
 * @returns {Promise<boolean>}
 */
export async function check(user, relation, object) {
  const fgaClient = getClient();
  const response = await fgaClient.check({ user, relation, object });
  return response.allowed === true;
}

/**
 * List all objects of a given type that a user has a relation on.
 * @param {string} user - e.g., "user:alice-uuid"
 * @param {string} relation - e.g., "can_view"
 * @param {string} type - e.g., "document"
 * @returns {Promise<string[]>} - list of object IDs (without type prefix)
 */
export async function listObjects(user, relation, type) {
  const fgaClient = getClient();
  const response = await fgaClient.listObjects({ user, relation, type });
  return (response.objects || []).map(obj => obj.replace(`${type}:`, ''));
}

/**
 * Write relationship tuples.
 * @param {Array<{user: string, relation: string, object: string}>} tuples
 */
export async function writeTuples(tuples) {
  const fgaClient = getClient();
  await fgaClient.write({ writes: tuples });
}

/**
 * Delete relationship tuples.
 * @param {Array<{user: string, relation: string, object: string}>} tuples
 */
export async function deleteTuples(tuples) {
  const fgaClient = getClient();
  await fgaClient.write({ deletes: tuples });
}

export function getStoreId() {
  return storeId;
}

export function getModelId() {
  return modelId;
}
