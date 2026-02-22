# VaultDrive

A Google Drive-like demo application built to demonstrate fine-grained authorization with OpenFGA, Keycloak, and PostgreSQL. This project is the companion code for the OpenFGA blog series.

## Architecture

```
                     +----------+
                     |  nginx   |  :80
                     |  gateway |
                     +----+-----+
                          |
              +-----------+-----------+
              |                       |
       +------+------+       +-------+-------+
       | vaultdrive   |       |   keycloak    |
       |   api :3001  |       |     :8080     |
       +------+-------+       +-------+-------+
              |                       |
       +------+-------+              |
       |               |             |
  +----+----+   +------+------+     |
  | openfga |   |  postgresql  +----+
  |  :8081  |   |    :5432     |
  +---------+   +--------------+
```

**Components:**

- **nginx gateway** -- Reverse proxy, single entry point on port 80
- **vaultdrive-api** -- Express.js REST API with OpenFGA authorization checks
- **keycloak** -- Identity provider (OIDC), manages users and authentication
- **openfga** -- Relationship-based authorization engine (Google Zanzibar model)
- **postgresql** -- Shared database for Keycloak, OpenFGA, and VaultDrive data

## Authorization Model

The OpenFGA model implements hierarchical, org-scoped permissions:

- **org** -- admin, member (admin implies member)
- **folder** -- owner, editor, viewer with org-level inheritance and parent-child propagation
- **document** -- owner, editor, viewer with folder inheritance

Key features demonstrated:
- Org isolation (users in org-A cannot access org-B resources)
- Folder hierarchy (permissions propagate from parent to child)
- Direct sharing (grant access to a specific document without folder access)
- Dynamic data masking (field-level access based on relation)

## Quick Start

```bash
# 1. Copy environment file
cp .env.example .env

# 2. Start all services
make up

# 3. Wait for services to be healthy, then seed OpenFGA with demo data
make seed

# 4. View logs
make logs
```

## Demo Users

| Username | Password   | Org      | Role   | Notes                              |
|----------|------------|----------|--------|------------------------------------|
| alice    | alice123   | org-acme | member | Owner of documents in org-acme     |
| bob      | bob123     | org-acme | member | Viewer on specific doc only        |
| charlie  | charlie123 | org-beta | admin  | Admin of org-beta                  |
| admin    | admin123   | org-acme | admin  | Admin of org-acme                  |

## API Endpoints

| Method | Endpoint                                        | Description                     | Auth Required |
|--------|--------------------------------------------------|---------------------------------|---------------|
| POST   | /api/auth/callback                               | Token exchange + user sync      | No            |
| GET    | /api/auth/me                                     | Current user info               | Yes           |
| GET    | /api/orgs                                        | List user organizations         | Yes           |
| POST   | /api/orgs                                        | Create organization             | Yes           |
| GET    | /api/orgs/:orgId/folders                         | List folders in org             | Yes           |
| POST   | /api/orgs/:orgId/folders                         | Create folder                   | Yes           |
| GET    | /api/orgs/:orgId/documents                       | List documents in org           | Yes           |
| POST   | /api/orgs/:orgId/folders/:folderId/documents     | Create document in folder       | Yes           |
| GET    | /api/orgs/:orgId/documents/:docId                | Get document (data masked)      | Yes           |
| PUT    | /api/orgs/:orgId/documents/:docId                | Update document                 | Yes           |
| POST   | /api/orgs/:orgId/folders/:folderId/share         | Share folder with user          | Yes           |
| POST   | /api/orgs/:orgId/members                         | Add member to org               | Yes           |

## Testing with curl

### 1. Get an access token (using direct access grant for testing)

```bash
# Get token for alice
TOKEN=$(curl -s -X POST \
  'http://localhost:8080/realms/vaultdrive/protocol/openid-connect/token' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'grant_type=password' \
  -d 'client_id=vaultdrive-app' \
  -d 'username=alice' \
  -d 'password=alice123' | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")
```

### 2. List organizations

```bash
curl -s http://localhost:3001/api/orgs \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

### 3. List documents (data masking applied based on role)

```bash
ORG_ID="a1000000-0000-0000-0000-000000000001"
curl -s "http://localhost:3001/api/orgs/$ORG_ID/documents" \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

### 4. Get a single document (observe different fields based on relation)

```bash
DOC_ID="d1000000-0000-0000-0000-000000000001"
curl -s "http://localhost:3001/api/orgs/$ORG_ID/documents/$DOC_ID" \
  -H "Authorization: Bearer $TOKEN" | python3 -m json.tool
```

### 5. Try as bob (viewer -- fewer fields visible)

```bash
BOB_TOKEN=$(curl -s -X POST \
  'http://localhost:8080/realms/vaultdrive/protocol/openid-connect/token' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'grant_type=password' \
  -d 'client_id=vaultdrive-app' \
  -d 'username=bob' \
  -d 'password=bob123' | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

curl -s "http://localhost:3001/api/orgs/$ORG_ID/documents/$DOC_ID" \
  -H "Authorization: Bearer $BOB_TOKEN" | python3 -m json.tool
```

### 6. Test org isolation (charlie cannot see org-acme docs)

```bash
CHARLIE_TOKEN=$(curl -s -X POST \
  'http://localhost:8080/realms/vaultdrive/protocol/openid-connect/token' \
  -H 'Content-Type: application/x-www-form-urlencoded' \
  -d 'grant_type=password' \
  -d 'client_id=vaultdrive-app' \
  -d 'username=charlie' \
  -d 'password=charlie123' | python3 -c "import sys,json; print(json.load(sys.stdin)['access_token'])")

# This should return an empty list or 403
curl -s "http://localhost:3001/api/orgs/$ORG_ID/documents" \
  -H "Authorization: Bearer $CHARLIE_TOKEN" | python3 -m json.tool
```

## Running OpenFGA Model Tests

```bash
make openfga-test
```

This runs the test suite defined in `openfga/store.fga.yaml` against the authorization model using the OpenFGA CLI.

## Makefile Targets

| Target       | Description                              |
|--------------|------------------------------------------|
| up           | Build and start all services             |
| down         | Stop all services                        |
| seed         | Seed OpenFGA with demo tuples            |
| logs         | Tail logs from all services              |
| clean        | Stop services and remove volumes         |
| openfga-test | Run authorization model tests            |
| restart-api  | Restart only the API service             |

## Data Masking

The API implements dynamic data masking based on the user's relationship to a document:

| Access Level | Relations     | Visible Fields                                           |
|--------------|---------------|----------------------------------------------------------|
| 0 (public)   | none          | id, title, created_at, org_id, folder_id                 |
| 1 (viewer)   | viewer        | + content, tags, updated_at, created_by                  |
| 2 (editor)   | editor        | + sharing_settings, version_history, owner_id            |
| 3 (owner)    | owner         | + storage_quota, internal_notes                          |

## Blog Series

This project accompanies the OpenFGA blog series: https://francescomontelli.com/blog/openfga-series (placeholder)
