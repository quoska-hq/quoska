-- Only the source record ID is stored. The app chooses the route by notification type.
-- Earlier notifications have no reliable source ID and stay informational.
ALTER TABLE public.notifications ADD COLUMN target_id uuid;
COMMENT ON COLUMN public.notifications.target_id IS
  'ID of the related leave request, correction request or time entry, according to type.';
