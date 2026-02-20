import { Router } from 'express';
import config from '../config.js';
import authenticate from '../middleware/authenticate.js';
import { syncUserOnLogin } from '../services/keycloak-sync.js';

const router = Router();

/**
 * POST /api/auth/callback
 * Token exchange endpoint. Receives an authorization code from the client,
 * exchanges it for tokens with Keycloak, syncs the user to OpenFGA,
 * and returns the tokens.
 */
router.post('/callback', async (req, res, next) => {
  try {
    const { code, redirect_uri } = req.body;

    if (!code || !redirect_uri) {
      return res.status(400).json({ error: 'Missing code or redirect_uri' });
    }

    const params = new URLSearchParams();
    params.append('grant_type', 'authorization_code');
    params.append('client_id', config.keycloak.clientId);
    params.append('code', code);
    params.append('redirect_uri', redirect_uri);

    const tokenResponse = await fetch(config.keycloak.tokenUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      console.error('[auth] Token exchange failed:', errorText);
      return res.status(401).json({ error: 'Token exchange failed' });
    }

    const tokens = await tokenResponse.json();

    // Decode the access token to get user info for sync
    const payload = JSON.parse(
      Buffer.from(tokens.access_token.split('.')[1], 'base64url').toString()
    );

    const groups = (payload.groups || []).map((g) =>
      g.startsWith('/') ? g.slice(1) : g
    );

    const user = {
      sub: payload.sub,
      username: payload.preferred_username,
      groups,
      roles: payload.realm_access?.roles || [],
    };

    // Sync user-org relationships to OpenFGA
    await syncUserOnLogin(user);

    res.json({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_in: tokens.expires_in,
      user: {
        sub: user.sub,
        username: user.username,
        groups: user.groups,
        roles: user.roles,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/auth/me
 * Returns current user info extracted from the JWT.
 */
router.get('/me', authenticate, (req, res) => {
  res.json({
    sub: req.user.sub,
    username: req.user.username,
    email: req.user.email,
    roles: req.user.roles,
    groups: req.user.groups,
    clientId: req.user.clientId,
  });
});

export default router;
