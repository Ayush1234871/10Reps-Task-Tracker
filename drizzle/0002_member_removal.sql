CREATE TABLE removed_emails (email_hash TEXT PRIMARY KEY NOT NULL);
--> statement-breakpoint
CREATE TABLE retired_members (member_id TEXT PRIMARY KEY NOT NULL);
--> statement-breakpoint
CREATE TABLE storage_deletions (object_key TEXT PRIMARY KEY NOT NULL);
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS retired_record_insert BEFORE INSERT ON records
WHEN (NEW.kind='member' AND EXISTS(SELECT 1 FROM retired_members WHERE member_id=NEW.id))
 OR EXISTS(SELECT 1 FROM retired_members WHERE member_id=json_extract(NEW.data,'$.member') OR member_id=json_extract(NEW.data,'$.actorMember') OR member_id=json_extract(NEW.data,'$.previousData.member'))
BEGIN SELECT RAISE(ABORT,'This member has been removed. Refresh the workspace.'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS retired_record_update BEFORE UPDATE ON records
WHEN (NEW.kind='member' AND EXISTS(SELECT 1 FROM retired_members WHERE member_id=NEW.id))
 OR EXISTS(SELECT 1 FROM retired_members WHERE member_id=json_extract(NEW.data,'$.member') OR member_id=json_extract(NEW.data,'$.actorMember') OR member_id=json_extract(NEW.data,'$.previousData.member'))
BEGIN SELECT RAISE(ABORT,'This member has been removed. Refresh the workspace.'); END;
--> statement-breakpoint
CREATE TRIGGER IF NOT EXISTS retired_account_insert BEFORE INSERT ON accounts
WHEN EXISTS(SELECT 1 FROM retired_members WHERE member_id=NEW.member_id)
BEGIN SELECT RAISE(ABORT,'This member has been removed.'); END;
