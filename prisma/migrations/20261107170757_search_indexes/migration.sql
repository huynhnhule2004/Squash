-- SPEC §3 "Tìm kiếm" + D4 + D5: extension tiếng Việt và index GIN.
-- Prisma không biểu diễn được các index này trong schema.prisma.
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "Issue_searchText_trgm_idx" ON "Issue" USING GIN ("searchText" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Issue_values_gin_idx" ON "Issue" USING GIN ("values" jsonb_path_ops);
