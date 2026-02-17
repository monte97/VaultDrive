import 'dotenv/config';

const config = {
  port: parseInt(process.env.PORT, 10) || 3001,
  nodeEnv: process.env.NODE_ENV || 'development',

  database: {
    url: process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/vaultdrive',
  },

  openfga: {
    apiUrl: process.env.OPENFGA_API_URL || 'http://localhost:8081',
    storeId: process.env.OPENFGA_STORE_ID || '',
    modelId: process.env.OPENFGA_MODEL_ID || '',
  },

  keycloak: {
    url: process.env.KEYCLOAK_URL || 'http://localhost:8080',
    realm: process.env.KEYCLOAK_REALM || 'vaultdrive',
    clientId: process.env.KEYCLOAK_CLIENT_ID || 'vaultdrive-app',
  },
};

config.keycloak.issuer = `${config.keycloak.url}/realms/${config.keycloak.realm}`;
config.keycloak.jwksUrl = `${config.keycloak.issuer}/protocol/openid-connect/certs`;
config.keycloak.tokenUrl = `${config.keycloak.issuer}/protocol/openid-connect/token`;

export default config;
