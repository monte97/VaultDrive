import * as jose from 'jose';
import config from '../config.js';

let jwks = null;

function getJWKS() {
  if (!jwks) {
    jwks = jose.createRemoteJWKSet(new URL(config.keycloak.jwksUrl));
  }
  return jwks;
}

export default async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or invalid Authorization header' });
  }

  const token = authHeader.slice(7);

  try {
    const { payload } = await jose.jwtVerify(token, getJWKS(), {
      issuer: config.keycloak.issuer,
    });

    const roles = payload.realm_access?.roles || [];
    const groups = (payload.groups || []).map((g) =>
      g.startsWith('/') ? g.slice(1) : g
    );

    req.user = {
      sub: payload.sub,
      username: payload.preferred_username || payload.sub,
      email: payload.email || '',
      roles,
      groups,
      clientId: payload.azp || null,
      token,
    };

    next();
  } catch (err) {
    console.error('[auth] JWT verification failed:', err.message);
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}
