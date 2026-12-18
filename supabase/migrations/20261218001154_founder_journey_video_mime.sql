-- The homepage "founder journey" clips were GIFs of 3-51 MB each (147 MB for
-- all seven). The same clips as H.264 MP4 total about 3.6 MB, so the bucket
-- now also accepts video. GIF stays allowed so older rows keep working.
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/gif', 'video/mp4', 'video/webm']
WHERE id = 'founder-journey-gifs';
