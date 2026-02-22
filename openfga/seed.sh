#!/usr/bin/env bash
set -euo pipefail

OPENFGA_API="${OPENFGA_API_URL:-http://localhost:8081}"

# Deterministic user UUIDs matching keycloak/realm-export.json
ALICE_ID="u0000000-0000-0000-0000-000000000001"
BOB_ID="u0000000-0000-0000-0000-000000000002"
CHARLIE_ID="u0000000-0000-0000-0000-000000000003"
ADMIN_ID="u0000000-0000-0000-0000-000000000004"

# Resource UUIDs matching vaultdrive-api/src/db/schema.sql
ORG_ACME_ID="a1000000-0000-0000-0000-000000000001"
ORG_BETA_ID="b2000000-0000-0000-0000-000000000002"
FOLDER_ACME_ROOT="f1000000-0000-0000-0000-000000000001"
FOLDER_ACME_SUB="f2000000-0000-0000-0000-000000000002"
FOLDER_BETA_ROOT="f3000000-0000-0000-0000-000000000003"
DOC_ROADMAP="d1000000-0000-0000-0000-000000000001"
DOC_API_DESIGN="d2000000-0000-0000-0000-000000000002"
DOC_BETA_LAUNCH="d3000000-0000-0000-0000-000000000003"

echo "[seed] Waiting for OpenFGA to be ready..."
until curl -sf "${OPENFGA_API}/healthz" > /dev/null 2>&1; do
  sleep 2
  echo "[seed] Still waiting..."
done
echo "[seed] OpenFGA is ready."

# ---------------------------------------------------------------
# 1. Find existing store or create one
# ---------------------------------------------------------------
echo "[seed] Looking for existing store..."
STORES_RESPONSE=$(curl -sf "${OPENFGA_API}/stores")
STORE_ID=$(echo "$STORES_RESPONSE" | python3 -c "
import sys, json
data = json.load(sys.stdin)
stores = data.get('stores', [])
for s in stores:
    if s['name'] == 'vaultdrive':
        print(s['id'])
        sys.exit(0)
print('')
" 2>/dev/null || echo "")

if [ -z "$STORE_ID" ]; then
  echo "[seed] No existing store found. Creating..."
  STORE_RESPONSE=$(curl -sf -X POST "${OPENFGA_API}/stores" \
    -H "Content-Type: application/json" \
    -d '{"name": "vaultdrive"}')
  STORE_ID=$(echo "$STORE_RESPONSE" | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
  echo "[seed] Created store: ${STORE_ID}"
else
  echo "[seed] Using existing store: ${STORE_ID}"
fi

# ---------------------------------------------------------------
# 2. Get latest authorization model (written by the API on startup)
# ---------------------------------------------------------------
echo "[seed] Fetching latest authorization model..."
MODEL_RESPONSE=$(curl -sf "${OPENFGA_API}/stores/${STORE_ID}/authorization-models")
MODEL_ID=$(echo "$MODEL_RESPONSE" | python3 -c "
import sys, json
data = json.load(sys.stdin)
models = data.get('authorization_models', [])
if models:
    print(models[0]['id'])
else:
    print('')
")

if [ -z "$MODEL_ID" ]; then
  echo "[seed] ERROR: No authorization model found. Make sure the API has started first."
  echo "[seed] Run 'make up' and wait for the API to initialize, then run 'make seed'."
  exit 1
fi

echo "[seed] Using model: ${MODEL_ID}"

# ---------------------------------------------------------------
# 3. Helper function to write tuples
# ---------------------------------------------------------------
write_tuples() {
  local tuples_json="$1"
  curl -sf -X POST "${OPENFGA_API}/stores/${STORE_ID}/write" \
    -H "Content-Type: application/json" \
    -d "{
      \"writes\": {\"tuple_keys\": ${tuples_json}},
      \"authorization_model_id\": \"${MODEL_ID}\"
    }" > /dev/null
}

# ---------------------------------------------------------------
# 4. Org memberships (using Keycloak user UUIDs)
# ---------------------------------------------------------------
echo "[seed] Writing org memberships..."
write_tuples "[
  {\"user\": \"user:${ALICE_ID}\",   \"relation\": \"member\", \"object\": \"org:org-acme\"},
  {\"user\": \"user:${BOB_ID}\",     \"relation\": \"member\", \"object\": \"org:org-acme\"},
  {\"user\": \"user:${ADMIN_ID}\",   \"relation\": \"admin\",  \"object\": \"org:org-acme\"},
  {\"user\": \"user:${CHARLIE_ID}\", \"relation\": \"admin\",  \"object\": \"org:org-beta\"},
  {\"user\": \"user:${CHARLIE_ID}\", \"relation\": \"member\", \"object\": \"org:org-beta\"}
]"

# ---------------------------------------------------------------
# 5. Folder structure for org-acme (using DB UUIDs)
# ---------------------------------------------------------------
echo "[seed] Writing folder structure for org-acme..."
write_tuples "[
  {\"user\": \"org:org-acme\",              \"relation\": \"org\",    \"object\": \"folder:${FOLDER_ACME_ROOT}\"},
  {\"user\": \"user:${ALICE_ID}\",          \"relation\": \"owner\",  \"object\": \"folder:${FOLDER_ACME_ROOT}\"},
  {\"user\": \"org:org-acme\",              \"relation\": \"org\",    \"object\": \"folder:${FOLDER_ACME_SUB}\"},
  {\"user\": \"folder:${FOLDER_ACME_ROOT}\",\"relation\": \"parent\", \"object\": \"folder:${FOLDER_ACME_SUB}\"}
]"

# ---------------------------------------------------------------
# 6. Folder structure for org-beta
# ---------------------------------------------------------------
echo "[seed] Writing folder structure for org-beta..."
write_tuples "[
  {\"user\": \"org:org-beta\",              \"relation\": \"org\",   \"object\": \"folder:${FOLDER_BETA_ROOT}\"},
  {\"user\": \"user:${CHARLIE_ID}\",        \"relation\": \"owner\", \"object\": \"folder:${FOLDER_BETA_ROOT}\"}
]"

# ---------------------------------------------------------------
# 7. Documents in org-acme (using DB UUIDs)
# ---------------------------------------------------------------
echo "[seed] Writing documents for org-acme..."
write_tuples "[
  {\"user\": \"org:org-acme\",               \"relation\": \"org\",    \"object\": \"document:${DOC_ROADMAP}\"},
  {\"user\": \"user:${ALICE_ID}\",           \"relation\": \"owner\",  \"object\": \"document:${DOC_ROADMAP}\"},
  {\"user\": \"folder:${FOLDER_ACME_ROOT}\", \"relation\": \"parent\", \"object\": \"document:${DOC_ROADMAP}\"},
  {\"user\": \"org:org-acme\",               \"relation\": \"org\",    \"object\": \"document:${DOC_API_DESIGN}\"},
  {\"user\": \"user:${ALICE_ID}\",           \"relation\": \"owner\",  \"object\": \"document:${DOC_API_DESIGN}\"},
  {\"user\": \"folder:${FOLDER_ACME_SUB}\",  \"relation\": \"parent\", \"object\": \"document:${DOC_API_DESIGN}\"}
]"

# ---------------------------------------------------------------
# 8. Direct sharing: bob can view the roadmap document
# ---------------------------------------------------------------
echo "[seed] Writing direct sharing for bob..."
write_tuples "[
  {\"user\": \"user:${BOB_ID}\", \"relation\": \"viewer\", \"object\": \"document:${DOC_ROADMAP}\"}
]"

# ---------------------------------------------------------------
# 9. Documents in org-beta
# ---------------------------------------------------------------
echo "[seed] Writing documents for org-beta..."
write_tuples "[
  {\"user\": \"org:org-beta\",               \"relation\": \"org\",    \"object\": \"document:${DOC_BETA_LAUNCH}\"},
  {\"user\": \"user:${CHARLIE_ID}\",         \"relation\": \"owner\",  \"object\": \"document:${DOC_BETA_LAUNCH}\"},
  {\"user\": \"folder:${FOLDER_BETA_ROOT}\", \"relation\": \"parent\", \"object\": \"document:${DOC_BETA_LAUNCH}\"}
]"

echo ""
echo "[seed] Done. Store ID: ${STORE_ID}, Model ID: ${MODEL_ID}"
echo "[seed] Seeded:"
echo "  - 2 orgs: org-acme, org-beta"
echo "  - 4 users: alice (member acme), bob (member acme + viewer doc), admin (admin acme), charlie (admin beta)"
echo "  - 3 folders: acme-root, acme-subfolder, beta-root"
echo "  - 3 documents: roadmap (acme), api-design (acme/subfolder), beta-launch (beta)"
