-- تقويم خاص لكل من المدير والمساعد: كل مهمة لصاحبها وحده، ولا يراها الآخر
SET search_path = maktab, pg_temp;
ALTER TABLE private_tasks DROP CONSTRAINT private_tasks_owner_role_check;
ALTER TABLE private_tasks ADD CONSTRAINT private_tasks_owner_role_check CHECK (owner_role IN ('director', 'assistant'));
ALTER POLICY owner ON private_tasks USING (owner_id = uid() AND is_manager()) WITH CHECK (owner_id = uid() AND is_manager());
RESET search_path;
