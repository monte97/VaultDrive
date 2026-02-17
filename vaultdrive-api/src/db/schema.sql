CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Organizations
CREATE TABLE IF NOT EXISTS orgs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Folders (self-referencing for nesting)
CREATE TABLE IF NOT EXISTS folders (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    parent_id UUID REFERENCES folders(id) ON DELETE CASCADE,
    created_by VARCHAR(255) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_folders_org ON folders(org_id);
CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);

-- Documents
CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    title VARCHAR(500) NOT NULL,
    content TEXT DEFAULT '',
    org_id UUID NOT NULL REFERENCES orgs(id) ON DELETE CASCADE,
    folder_id UUID REFERENCES folders(id) ON DELETE SET NULL,
    created_by VARCHAR(255) NOT NULL,
    owner_id VARCHAR(255) NOT NULL,
    tags TEXT[] DEFAULT '{}',
    storage_quota INT DEFAULT 0,
    internal_notes TEXT DEFAULT '',
    version_history JSONB DEFAULT '[]'::jsonb,
    sharing_settings JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_documents_org ON documents(org_id);
CREATE INDEX IF NOT EXISTS idx_documents_folder ON documents(folder_id);
CREATE INDEX IF NOT EXISTS idx_documents_owner ON documents(owner_id);

-- Field-level access classifications for data masking
-- access_level: 0=public, 1=viewer, 2=editor, 3=owner
CREATE TABLE IF NOT EXISTS field_classifications (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    resource_type VARCHAR(100) NOT NULL,
    field_name VARCHAR(100) NOT NULL,
    access_level INT NOT NULL CHECK (access_level >= 0 AND access_level <= 3),
    description VARCHAR(500) DEFAULT '',
    UNIQUE(resource_type, field_name)
);

-- Seed field classifications for documents
INSERT INTO field_classifications (resource_type, field_name, access_level, description) VALUES
    ('document', 'id',                0, 'Document identifier - visible to everyone'),
    ('document', 'title',             0, 'Document title - visible to everyone'),
    ('document', 'created_at',        0, 'Creation timestamp - visible to everyone'),
    ('document', 'org_id',            0, 'Organization reference - visible to everyone'),
    ('document', 'folder_id',         0, 'Folder reference - visible to everyone'),
    ('document', 'content',           1, 'Document body - visible to viewers and above'),
    ('document', 'tags',              1, 'Document tags - visible to viewers and above'),
    ('document', 'updated_at',        1, 'Last update timestamp - visible to viewers and above'),
    ('document', 'created_by',        1, 'Creator identifier - visible to viewers and above'),
    ('document', 'sharing_settings',  2, 'Sharing configuration - visible to editors and above'),
    ('document', 'version_history',   2, 'Version log - visible to editors and above'),
    ('document', 'owner_id',          2, 'Owner identifier - visible to editors and above'),
    ('document', 'storage_quota',     3, 'Storage quota bytes - visible to owners only'),
    ('document', 'internal_notes',    3, 'Internal admin notes - visible to owners only')
ON CONFLICT (resource_type, field_name) DO NOTHING;

-- Seed demo orgs
INSERT INTO orgs (id, name) VALUES
    ('a1000000-0000-0000-0000-000000000001', 'org-acme'),
    ('b2000000-0000-0000-0000-000000000002', 'org-beta')
ON CONFLICT (name) DO NOTHING;

-- Seed demo folders
INSERT INTO folders (id, name, org_id, parent_id, created_by) VALUES
    ('f1000000-0000-0000-0000-000000000001', 'acme-root',      'a1000000-0000-0000-0000-000000000001', NULL,                                      'alice'),
    ('f2000000-0000-0000-0000-000000000002', 'acme-subfolder',  'a1000000-0000-0000-0000-000000000001', 'f1000000-0000-0000-0000-000000000001',     'alice'),
    ('f3000000-0000-0000-0000-000000000003', 'beta-root',       'b2000000-0000-0000-0000-000000000002', NULL,                                      'charlie')
ON CONFLICT (id) DO NOTHING;

-- Seed demo documents
INSERT INTO documents (id, title, content, org_id, folder_id, created_by, owner_id, tags, storage_quota, internal_notes, version_history, sharing_settings) VALUES
    ('d1000000-0000-0000-0000-000000000001',
     'Project Roadmap',
     'This is the Q1 roadmap for Acme Corp. It includes milestones and deliverables.',
     'a1000000-0000-0000-0000-000000000001',
     'f1000000-0000-0000-0000-000000000001',
     'alice', 'alice',
     ARRAY['roadmap', 'planning'],
     10485760,
     'Review before board meeting',
     '[{"version": 1, "date": "2024-01-15", "author": "alice", "summary": "Initial draft"}]'::jsonb,
     '{"link_sharing": false, "expires_at": null}'::jsonb),

    ('d2000000-0000-0000-0000-000000000002',
     'API Design Doc',
     'REST API design document for the new microservice architecture.',
     'a1000000-0000-0000-0000-000000000001',
     'f2000000-0000-0000-0000-000000000002',
     'alice', 'alice',
     ARRAY['api', 'architecture'],
     5242880,
     'Contains confidential architecture decisions',
     '[{"version": 1, "date": "2024-02-01", "author": "alice", "summary": "First version"}]'::jsonb,
     '{"link_sharing": true, "expires_at": "2025-12-31"}'::jsonb),

    ('d3000000-0000-0000-0000-000000000003',
     'Beta Launch Plan',
     'Launch plan for Beta Corp new product line.',
     'b2000000-0000-0000-0000-000000000002',
     'f3000000-0000-0000-0000-000000000003',
     'charlie', 'charlie',
     ARRAY['launch', 'product'],
     2097152,
     'Confidential - do not share outside org',
     '[{"version": 1, "date": "2024-03-01", "author": "charlie", "summary": "Draft plan"}]'::jsonb,
     '{"link_sharing": false, "expires_at": null}'::jsonb)
ON CONFLICT (id) DO NOTHING;
