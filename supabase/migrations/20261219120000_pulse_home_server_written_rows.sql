-- Pulse Home rows are written only by the server (2026-12-19).
--
-- chatbot-streaming saves both the founder's message and Pulse's answer with
-- the service role, which bypasses RLS. The permissive INSERT policy still let
-- a signed-in user add rows to their own pulse_home conversation, so a forged
-- role='assistant' row with a homeTurnId would be replayed as Pulse's answer
-- and read back into later turns as something Pulse said. No browser code
-- writes these rows (checked: only selects), so client inserts into pulse_home
-- conversations are refused outright. Other chatbot purposes are unchanged.
-- Update and delete were already refused: no permissive policy allows them.

DROP POLICY IF EXISTS pulse_home_server_writes_only ON public.chatbot_messages;
CREATE POLICY pulse_home_server_writes_only ON public.chatbot_messages
  AS RESTRICTIVE
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    NOT EXISTS (
      SELECT 1 FROM public.chatbot_conversations c
      WHERE c.id = chatbot_messages.conversation_id AND c.purpose = 'pulse_home'
    )
  );
