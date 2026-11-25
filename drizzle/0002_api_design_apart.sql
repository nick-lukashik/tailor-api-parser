-- "API design" is a practice of its own, not a spelling of "APIs" (seen on a real posting): the card kept "APIs".
INSERT INTO "skill_terms" ("key", "name", "kind") VALUES ('apidesign', 'API design', 'keyword')
ON CONFLICT ("key") DO UPDATE SET "name" = excluded."name", "kind" = excluded."kind", "updated_at" = now();
