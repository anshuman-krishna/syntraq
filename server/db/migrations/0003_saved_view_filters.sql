-- saved views stored v1's filter names, which nothing reads any more. a null in a
-- json patch removes the key.
UPDATE saved_views SET filters = json_patch(filters, json_object(
  'search', coalesce(filters ->> 'search', filters ->> 'searchQuery'),
  'role', coalesce(filters ->> 'role', nullif(filters ->> 'filterRole', 'all')),
  'status', coalesce(filters ->> 'status', nullif(filters ->> 'filterStatus', 'all')),
  'searchQuery', NULL,
  'filterRole', NULL,
  'filterStatus', NULL,
  'sortField', NULL,
  'sortDirection', NULL
)) WHERE json_valid(filters);
