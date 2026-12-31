-- حساب طلب التصاميم: كامل صلاحيات قسم التصاميم، ولا وصول له إلى الخطط والمشاريع والمهام الخاصة
SET search_path = maktab, pg_temp;
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('director', 'assistant', 'designer', 'requester'));

CREATE FUNCTION can_ask() RETURNS boolean LANGUAGE sql STABLE SET search_path = maktab, pg_temp AS
  $$ SELECT coalesce(urole() IN ('director', 'assistant', 'requester'), false) $$;
REVOKE ALL ON FUNCTION can_ask() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION can_ask() TO maktab_app;

CREATE OR REPLACE FUNCTION guard_design() RETURNS trigger LANGUAGE plpgsql SET search_path = maktab, pg_temp AS $$
BEGIN
  IF uid() IS NULL THEN RETURN NEW; END IF;
  IF (NEW.id, NEW.assoc, NEW.title, NEW.content, NEW.requester_id, NEW.designer_id, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.assoc, OLD.title, OLD.content, OLD.requester_id, OLD.designer_id, OLD.created_at) THEN
    RAISE EXCEPTION 'immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.due IS DISTINCT FROM OLD.due AND NOT can_ask() THEN
    RAISE EXCEPTION 'due' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> OLD.status THEN
    IF OLD.status = 'new' AND NEW.status = 'progress' AND uid() = OLD.designer_id THEN NULL;
    ELSIF OLD.status IN ('progress', 'revision') AND NEW.status = 'delivered' AND uid() = OLD.designer_id
      AND EXISTS (SELECT 1 FROM files f JOIN deliveries d ON d.id = f.delivery_id
                  WHERE d.design_id = OLD.id AND d.seq = (SELECT max(seq) FROM deliveries WHERE design_id = OLD.id)
                    AND d.seq > coalesce((SELECT max(after_seq) FROM revisions WHERE design_id = OLD.id), 0)) THEN NULL;
    ELSIF OLD.status = 'delivered' AND NEW.status = 'revision' AND can_ask()
      AND EXISTS (SELECT 1 FROM revisions r WHERE r.design_id = OLD.id
                    AND r.after_seq = (SELECT max(seq) FROM deliveries WHERE design_id = OLD.id)) THEN NULL;
    ELSE RAISE EXCEPTION 'transition' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;

ALTER POLICY see ON designs USING (can_ask() OR designer_id = uid());
ALTER POLICY ask ON designs WITH CHECK (can_ask() AND requester_id = uid() AND status = 'new' AND received_at IS NULL);
ALTER POLICY act ON designs USING (can_ask() OR designer_id = uid());
ALTER POLICY revise ON revisions
  WITH CHECK (can_ask() AND author_id = uid() AND EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id AND d.status = 'delivered'));

UPDATE associations a SET name = v.name, color = v.color FROM (VALUES
  ('youth', 'جمعية آفاق الخير الشبابية', '#F9AB2D'), ('huda', 'جمعية آفاق الهدى للعناية بالمساجد', '#057778'),
  ('shifa', 'جمعية شفا للتنمية الصحية المستدامة', '#9E8D61')) v (id, name, color) WHERE a.id = v.id;
RESET search_path;
