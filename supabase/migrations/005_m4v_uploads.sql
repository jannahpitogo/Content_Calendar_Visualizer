-- Run in the Supabase SQL Editor after 003. Safe to run more than once.
-- Allows .m4v videos, which some browsers report as video/x-m4v.
update storage.buckets
set allowed_mime_types = array_append(allowed_mime_types, 'video/x-m4v')
where id = 'media' and not ('video/x-m4v' = any(allowed_mime_types));
