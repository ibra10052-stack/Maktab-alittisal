-- مخزن خاص للملفات: لا سياسات عليه، فلا يصل إليه إلا خادم التطبيق بروابط قصيرة الصلاحية
INSERT INTO storage.buckets (id, name, public, file_size_limit) VALUES ('maktab', 'maktab', false, 52428800) ON CONFLICT (id) DO NOTHING;

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

INSERT INTO maktab.settings VALUES ('cron_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')), ('reminder_hour', '9') ON CONFLICT DO NOTHING;

-- يوقظ الخادم عند وجود تذكير مستحق فقط، ومرة كل ساعة للتنظيف
CREATE FUNCTION maktab.wake() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = maktab, pg_temp AS $$
DECLARE
  r timestamp := now() AT TIME ZONE 'Asia/Riyadh';
  url text := (SELECT value FROM settings WHERE key = 'function_url');
BEGIN
  IF url IS NULL THEN RETURN; END IF;
  IF extract(minute FROM r) = 17 OR (extract(hour FROM r) >= (SELECT value::int FROM settings WHERE key = 'reminder_hour')
      AND EXISTS (SELECT 1 FROM reminders WHERE sent_at IS NULL AND remind_on = r::date)) THEN
    PERFORM net.http_post(url := url || '/tick', body := '{}'::jsonb, timeout_milliseconds := 30000,
      headers := jsonb_build_object('Content-Type', 'application/json', 'X-Cron', (SELECT value FROM settings WHERE key = 'cron_secret')));
  END IF;
END $$;
REVOKE ALL ON FUNCTION maktab.wake() FROM PUBLIC;
SELECT cron.schedule('maktab-wake', '* * * * *', 'SELECT maktab.wake()');
