-- دور التطبيق: كل طلب مستخدم يعمل به، فتسري عليه سياسات الصفوف. المالك للتهيئة والمهام الخلفية فقط.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'maktab_app') THEN
    CREATE ROLE maktab_app NOLOGIN NOINHERIT;
  END IF;
END $$;
GRANT maktab_app TO CURRENT_USER;

-- مخطط مستقل غير معروض عبر واجهة Supabase العامة، ولا صلاحية فيه لأدوارها
CREATE SCHEMA maktab;
REVOKE ALL ON SCHEMA maktab FROM PUBLIC;
SET search_path = maktab, pg_temp;

CREATE TABLE settings (key text PRIMARY KEY, value text NOT NULL);

CREATE TABLE users (
  id smallint PRIMARY KEY,
  username text NOT NULL UNIQUE,
  display_name text NOT NULL,
  role text NOT NULL CHECK (role IN ('director', 'assistant', 'designer')),
  password_hash text NOT NULL,
  password_changed_at timestamptz,
  UNIQUE (id, role)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash bytea NOT NULL UNIQUE,
  user_id smallint NOT NULL REFERENCES users ON DELETE CASCADE,
  -- قناة التحديث الفوري: اسم عشوائي لكل جلسة، ولا يمر فيها أي محتوى
  channel text NOT NULL,
  created_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE TABLE login_attempts (id bigserial PRIMARY KEY, username text NOT NULL, ip text NOT NULL, at timestamptz NOT NULL);
CREATE INDEX ON login_attempts (at);

CREATE TABLE associations (
  id text PRIMARY KEY, name text NOT NULL, color text NOT NULL, logo text NOT NULL, sort smallint NOT NULL
);
CREATE TABLE projects (
  id uuid PRIMARY KEY,
  assoc text NOT NULL REFERENCES associations,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  version int NOT NULL DEFAULT 1,
  created_by smallint NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL,
  UNIQUE (id, assoc)
);
CREATE INDEX ON projects (assoc);
CREATE TABLE works (
  id uuid PRIMARY KEY,
  assoc text NOT NULL REFERENCES associations,
  project_id uuid,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  date date NOT NULL,
  done boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,
  created_by smallint NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL,
  updated_by smallint NOT NULL REFERENCES users,
  updated_at timestamptz NOT NULL,
  -- يمنع ربط عمل بمشروع يتبع جمعية أخرى
  FOREIGN KEY (project_id, assoc) REFERENCES projects (id, assoc) ON DELETE CASCADE
);
CREATE INDEX ON works (assoc, date);
CREATE INDEX ON works (project_id, date);

CREATE TABLE private_tasks (
  id uuid PRIMARY KEY,
  owner_id smallint NOT NULL,
  owner_role text NOT NULL DEFAULT 'director' CHECK (owner_role = 'director'),
  assoc text NOT NULL REFERENCES associations,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  details text NOT NULL DEFAULT '' CHECK (char_length(details) <= 20000),
  date date NOT NULL,
  done boolean NOT NULL DEFAULT false,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  FOREIGN KEY (owner_id, owner_role) REFERENCES users (id, role)
);
CREATE INDEX ON private_tasks (owner_id, date);

CREATE TABLE designs (
  id uuid PRIMARY KEY,
  number bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  assoc text NOT NULL REFERENCES associations,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 300),
  content text NOT NULL DEFAULT '' CHECK (char_length(content) <= 100000),
  due date,
  requester_id smallint NOT NULL REFERENCES users,
  designer_id smallint NOT NULL REFERENCES users,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'progress', 'delivered', 'revision')),
  received_at timestamptz,
  version int NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL
);
CREATE INDEX ON designs (assoc, status);
CREATE TABLE deliveries (
  id uuid PRIMARY KEY,
  design_id uuid NOT NULL REFERENCES designs ON DELETE CASCADE,
  seq int NOT NULL,
  designer_id smallint NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL,
  UNIQUE (design_id, seq), UNIQUE (id, design_id)
);
CREATE TABLE revisions (
  id uuid PRIMARY KEY,
  design_id uuid NOT NULL REFERENCES designs ON DELETE CASCADE,
  after_seq int NOT NULL,
  note text NOT NULL CHECK (char_length(btrim(note)) BETWEEN 1 AND 20000),
  author_id smallint NOT NULL REFERENCES users,
  created_at timestamptz NOT NULL,
  UNIQUE (design_id, after_seq)
);
-- الملف مسودة لا يراها إلا رافعها حتى يُربط بطلب أو بتسليم
CREATE TABLE files (
  id uuid PRIMARY KEY,
  uploader_id smallint NOT NULL REFERENCES users,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 255),
  mime text NOT NULL,
  size bigint NOT NULL,
  complete boolean NOT NULL DEFAULT false,
  design_id uuid REFERENCES designs ON DELETE CASCADE,
  delivery_id uuid,
  position int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL,
  FOREIGN KEY (delivery_id, design_id) REFERENCES deliveries (id, design_id) ON DELETE CASCADE,
  CHECK (design_id IS NULL OR complete)
);
CREATE INDEX ON files (design_id);
CREATE TABLE notifications (
  id bigserial PRIMARY KEY,
  user_id smallint NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL,
  item_type text NOT NULL CHECK (item_type IN ('work', 'task', 'design')),
  item_id uuid NOT NULL,
  actor_id smallint REFERENCES users,
  created_at timestamptz NOT NULL,
  read_at timestamptz
);
CREATE INDEX ON notifications (user_id, created_at DESC);
CREATE INDEX ON notifications (item_id);
CREATE UNIQUE INDEX one_unread_per_event ON notifications (user_id, kind, item_id) WHERE read_at IS NULL;

CREATE TABLE reminders (
  item_type text NOT NULL CHECK (item_type IN ('work', 'task', 'design')),
  item_id uuid NOT NULL,
  user_id smallint NOT NULL REFERENCES users ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('eve', 'day')),
  remind_on date NOT NULL,
  sent_at timestamptz,
  PRIMARY KEY (item_id, user_id, kind, remind_on)
);
CREATE INDEX ON reminders (remind_on) WHERE sent_at IS NULL;

-- اشتراك الجهاز تابع للجلسة: ينتهي بانتهائها
CREATE TABLE push_subscriptions (
  endpoint text PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES sessions ON DELETE CASCADE,
  user_id smallint NOT NULL REFERENCES users ON DELETE CASCADE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  created_at timestamptz NOT NULL
);

-- هوية الطلب
CREATE FUNCTION uid() RETURNS smallint LANGUAGE sql STABLE SET search_path = maktab, pg_temp AS
  $$ SELECT nullif(current_setting('app.uid', true), '')::smallint $$;
CREATE FUNCTION urole() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = maktab, pg_temp AS
  $$ SELECT role FROM users WHERE id = uid() $$;
CREATE FUNCTION is_manager() RETURNS boolean LANGUAGE sql STABLE SET search_path = maktab, pg_temp AS
  $$ SELECT coalesce(urole() IN ('director', 'assistant'), false) $$;

-- دورة حياة التصميم مفروضة في القاعدة نفسها
CREATE FUNCTION guard_design() RETURNS trigger LANGUAGE plpgsql SET search_path = maktab, pg_temp AS $$
BEGIN
  IF uid() IS NULL THEN RETURN NEW; END IF;
  IF (NEW.id, NEW.assoc, NEW.title, NEW.content, NEW.requester_id, NEW.designer_id, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.assoc, OLD.title, OLD.content, OLD.requester_id, OLD.designer_id, OLD.created_at) THEN
    RAISE EXCEPTION 'immutable' USING ERRCODE = '42501';
  END IF;
  IF NEW.due IS DISTINCT FROM OLD.due AND NOT is_manager() THEN
    RAISE EXCEPTION 'due' USING ERRCODE = '42501';
  END IF;
  IF NEW.status <> OLD.status THEN
    IF OLD.status = 'new' AND NEW.status = 'progress' AND uid() = OLD.designer_id THEN NULL;
    ELSIF OLD.status IN ('progress', 'revision') AND NEW.status = 'delivered' AND uid() = OLD.designer_id
      AND EXISTS (SELECT 1 FROM files f JOIN deliveries d ON d.id = f.delivery_id
                  WHERE d.design_id = OLD.id AND d.seq = (SELECT max(seq) FROM deliveries WHERE design_id = OLD.id)
                    AND d.seq > coalesce((SELECT max(after_seq) FROM revisions WHERE design_id = OLD.id), 0)) THEN NULL;
    ELSIF OLD.status = 'delivered' AND NEW.status = 'revision' AND is_manager()
      AND EXISTS (SELECT 1 FROM revisions r WHERE r.design_id = OLD.id
                    AND r.after_seq = (SELECT max(seq) FROM deliveries WHERE design_id = OLD.id)) THEN NULL;
    ELSE RAISE EXCEPTION 'transition' USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER guard_design BEFORE UPDATE ON designs FOR EACH ROW EXECUTE FUNCTION guard_design();

-- عند زوال العنصر تزول تنبيهاته وتذكيراته
CREATE FUNCTION drop_traces() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = maktab, pg_temp AS $$
BEGIN
  DELETE FROM notifications WHERE item_id = OLD.id;
  DELETE FROM reminders WHERE item_id = OLD.id;
  RETURN OLD;
END $$;
CREATE TRIGGER drop_traces AFTER DELETE ON works FOR EACH ROW EXECUTE FUNCTION drop_traces();
CREATE TRIGGER drop_traces AFTER DELETE ON private_tasks FOR EACH ROW EXECUTE FUNCTION drop_traces();

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA maktab FROM PUBLIC;
GRANT EXECUTE ON FUNCTION uid(), urole(), is_manager() TO maktab_app;
GRANT USAGE ON SCHEMA maktab TO maktab_app;
GRANT SELECT (id, display_name, role) ON users TO maktab_app;
GRANT SELECT ON associations TO maktab_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON projects, works, private_tasks TO maktab_app;
GRANT SELECT, INSERT, UPDATE ON designs TO maktab_app;
GRANT SELECT, INSERT ON deliveries, revisions TO maktab_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON files TO maktab_app;
GRANT SELECT ON notifications TO maktab_app;
GRANT UPDATE (read_at) ON notifications TO maktab_app;

ALTER TABLE settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE associations ENABLE ROW LEVEL SECURITY;
CREATE POLICY names ON users FOR SELECT TO maktab_app USING (true);
CREATE POLICY names ON associations FOR SELECT TO maktab_app USING (true);
ALTER TABLE sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE works ENABLE ROW LEVEL SECURITY;
ALTER TABLE private_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE designs ENABLE ROW LEVEL SECURITY;
ALTER TABLE deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE files ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY managers ON projects TO maktab_app USING (is_manager()) WITH CHECK (is_manager());
CREATE POLICY managers ON works TO maktab_app USING (is_manager()) WITH CHECK (is_manager());
CREATE POLICY owner ON private_tasks TO maktab_app
  USING (owner_id = uid() AND urole() = 'director') WITH CHECK (owner_id = uid() AND urole() = 'director');

CREATE POLICY see ON designs FOR SELECT TO maktab_app USING (is_manager() OR designer_id = uid());
CREATE POLICY ask ON designs FOR INSERT TO maktab_app
  WITH CHECK (is_manager() AND requester_id = uid() AND status = 'new' AND received_at IS NULL);
CREATE POLICY act ON designs FOR UPDATE TO maktab_app USING (is_manager() OR designer_id = uid());

CREATE POLICY see ON deliveries FOR SELECT TO maktab_app USING (EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id));
CREATE POLICY deliver ON deliveries FOR INSERT TO maktab_app
  WITH CHECK (designer_id = uid() AND EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id AND d.designer_id = uid() AND d.status IN ('progress', 'revision')));
CREATE POLICY see ON revisions FOR SELECT TO maktab_app USING (EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id));
CREATE POLICY revise ON revisions FOR INSERT TO maktab_app
  WITH CHECK (is_manager() AND author_id = uid() AND EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id AND d.status = 'delivered'));

CREATE POLICY see ON files FOR SELECT TO maktab_app
  USING (uploader_id = uid() OR (design_id IS NOT NULL AND EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id)));
CREATE POLICY draft ON files FOR INSERT TO maktab_app WITH CHECK (uploader_id = uid() AND design_id IS NULL AND delivery_id IS NULL);
-- بعد الربط لا يُستبدل الملف ولا يُحذف
CREATE POLICY link ON files FOR UPDATE TO maktab_app USING (uploader_id = uid() AND design_id IS NULL)
  WITH CHECK (uploader_id = uid() AND (design_id IS NULL
    OR (delivery_id IS NULL AND EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id AND d.requester_id = uid() AND d.status = 'new'))
    OR (delivery_id IS NOT NULL AND EXISTS (SELECT 1 FROM designs d WHERE d.id = design_id AND d.designer_id = uid() AND d.status IN ('progress', 'revision')))));
CREATE POLICY discard ON files FOR DELETE TO maktab_app USING (uploader_id = uid() AND design_id IS NULL);
CREATE POLICY mine ON notifications TO maktab_app USING (user_id = uid()) WITH CHECK (user_id = uid());

INSERT INTO associations VALUES
  ('youth', 'جمعية آفاق الخير الشبابية', '#A8D9AE', 'youth.png', 1),
  ('huda', 'جمعية آفاق الهدى للعناية بالمساجد', '#F58A61', 'huda.png', 2),
  ('shifa', 'جمعية شفاء', '#EDDDC7', 'shifa.png', 3);

RESET search_path;
