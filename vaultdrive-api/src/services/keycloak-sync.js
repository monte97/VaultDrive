import { writeTuples, check } from './openfga.js';

/**
 * Sync user-to-org relationships from JWT group claims into OpenFGA.
 * Called on login/token exchange. For each group in the JWT (mapped from
 * Keycloak groups), writes a member or admin tuple if not already present.
 *
 * Groups in Keycloak map to orgs in OpenFGA:
 *   KC group "org-acme" -> OpenFGA tuple (user:{sub}, member, org:org-acme)
 *
 * @param {object} user - The decoded user object from JWT
 * @param {string} user.sub - Keycloak user ID
 * @param {string[]} user.groups - Groups from JWT (stripped of leading /)
 * @param {string[]} user.roles - Realm roles from token
 */
export async function syncUserOnLogin(user) {
  if (!user.sub || !user.groups || user.groups.length === 0) {
    console.log('[keycloak-sync] Skipping sync: missing sub or groups');
    return;
  }

  const userId = `user:${user.sub}`;
  const isAdmin = user.roles.includes('admin');

  for (const group of user.groups) {
    const orgObject = `org:${group}`;

    try {
      const isMember = await check(userId, 'member', orgObject);

      if (!isMember) {
        const relation = isAdmin ? 'admin' : 'member';

        await writeTuples([
          {
            user: userId,
            relation,
            object: orgObject,
          },
        ]);

        console.log(`[keycloak-sync] Synced ${user.username} as ${relation} of ${group}`);
      } else {
        console.log(`[keycloak-sync] ${user.username} already synced to ${group}`);
      }
    } catch (err) {
      console.error(`[keycloak-sync] Failed to sync ${user.username} to ${group}:`, err.message);
    }
  }
}
