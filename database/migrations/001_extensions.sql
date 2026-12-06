-- 001_extensions.sql
-- Enable PostgreSQL extensions required by DriveWise (pgvector + crypto helpers).

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
