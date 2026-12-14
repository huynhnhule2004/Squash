-- D64: thêm trường "Video (link)" (URL, không bắt buộc) cho các dự án đã có trước D64.
-- Chỉ dự án có trường ảnh (IMAGES) đang dùng; đặt ngay sau trường ảnh đầu tiên.
-- Bỏ qua dự án đã có key video_link hoặc đã tự thêm trường Link có chữ "video" trong tên.

-- 1) Dời các trường phía sau trường ảnh xuống một bậc
UPDATE "TemplateField" f
SET "order" = f."order" + 1
FROM (
  SELECT p.id AS project_id,
         (SELECT MIN(i."order") FROM "TemplateField" i
           WHERE i."projectId" = p.id AND i."type" = 'IMAGES' AND i."archivedAt" IS NULL) AS img_order
  FROM "Project" p
  WHERE NOT EXISTS (
    SELECT 1 FROM "TemplateField" v
    WHERE v."projectId" = p.id AND (v."key" = 'video_link' OR (v."type" = 'URL' AND v."label" ILIKE '%video%'))
  )
) t
WHERE f."projectId" = t.project_id AND t.img_order IS NOT NULL AND f."order" > t.img_order;

-- 2) Chèn trường mới ngay sau trường ảnh
INSERT INTO "TemplateField" ("id", "projectId", "key", "label", "type", "required", "helpText", "order", "showInList", "rememberValue")
SELECT gen_random_uuid()::text, t.project_id, 'video_link', 'Video (link)', 'URL', false,
       'Dán link video tái hiện lỗi (Google Drive, YouTube, Loom…) — video không tải lên Squash',
       t.img_order + 1, false, false
FROM (
  SELECT p.id AS project_id,
         (SELECT MIN(i."order") FROM "TemplateField" i
           WHERE i."projectId" = p.id AND i."type" = 'IMAGES' AND i."archivedAt" IS NULL) AS img_order
  FROM "Project" p
  WHERE NOT EXISTS (
    SELECT 1 FROM "TemplateField" v
    WHERE v."projectId" = p.id AND (v."key" = 'video_link' OR (v."type" = 'URL' AND v."label" ILIKE '%video%'))
  )
) t
WHERE t.img_order IS NOT NULL;
