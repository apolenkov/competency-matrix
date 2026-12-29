CREATE SCHEMA IF NOT EXISTS "public";
CREATE TYPE "Mode" AS ENUM ('TRAINING', 'WORK');
CREATE TYPE "Side" AS ENUM ('SELF', 'LEAD', 'ADMIN');
CREATE TYPE "SendingKind" AS ENUM ('SENT', 'RECALLED');
CREATE TYPE "AuditAction" AS ENUM ('SIGN_IN', 'VIEW_RATINGS', 'CHANGE_ACCESS', 'CHANGE_REVIEWER', 'CHANGE_ROLE', 'CHANGE_TEAM', 'OPEN_PERIOD', 'CLOSE_PERIOD', 'IMPORT_BOOK', 'EXPORT_BOOK', 'CHANGE_PERSON', 'RATE_AS_ADMIN', 'CHANGE_CATALOG', 'CHANGE_DICTIONARY', 'DELETE_ENTRY', 'RESTORE_ENTRY', 'SIGN_IN_LINK', 'CHANGE_PERSONAL_SKILL');
CREATE TYPE "PersonalDecision" AS ENUM ('PROPOSED', 'KEPT', 'SHARED');
CREATE TYPE "RatingMode" AS ENUM ('LEAD', 'SELF', 'ADMIN', 'NONE');

CREATE TABLE "Installation" (
  "id" INTEGER PRIMARY KEY DEFAULT 1,
  "mode" "Mode" NOT NULL
);

CREATE TABLE "Person" (
  "id" TEXT PRIMARY KEY,
  "bookId" TEXT,
  "name" TEXT NOT NULL,
  "email" TEXT,
  "ssoSubject" TEXT,
  "passwordHash" TEXT,
  "isAdmin" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "role" TEXT,
  "manualRole" TEXT,
  "isFemale" BOOLEAN NOT NULL DEFAULT false,
  "assignedLevel" TEXT NOT NULL DEFAULT '',
  "jobTitleId" TEXT,
  "gradeId" TEXT,
  "deletedAt" TIMESTAMP(3),
  "ratingMode" "RatingMode" NOT NULL DEFAULT 'LEAD',
  "teamId" TEXT
);

CREATE TABLE "PersonalSkill" (
  "id" TEXT PRIMARY KEY,
  "personId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "name" TEXT NOT NULL,
  "about" TEXT NOT NULL DEFAULT '',
  "value" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deletedAt" TIMESTAMP(3),
  "decision" "PersonalDecision" NOT NULL DEFAULT 'PROPOSED',
  "decidedAt" TIMESTAMP(3),
  "decidedById" TEXT REFERENCES "Person" ON DELETE SET NULL ON UPDATE CASCADE,
  "sharedSkillId" TEXT
);

CREATE TABLE "PasswordLink" (
  "personId" TEXT PRIMARY KEY REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3)
);

CREATE TABLE "SignInFailure" (
  "emailHash" TEXT PRIMARY KEY,
  "count" INTEGER NOT NULL,
  "lockedUntil" TIMESTAMP(3),
  "changedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "SignInTry" (
  "id" TEXT PRIMARY KEY,
  "addressHash" TEXT NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Team" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "leadId" TEXT REFERENCES "Person" ON DELETE SET NULL ON UPDATE CASCADE,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "Session" (
  "tokenHash" TEXT PRIMARY KEY,
  "personId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "samlRequestId" TEXT
);

CREATE TABLE "SamlRequest" (
  "id" TEXT PRIMARY KEY,
  "value" TEXT NOT NULL,
  "returnTo" TEXT NOT NULL DEFAULT '/',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Period" (
  "id" TEXT PRIMARY KEY,
  "code" INTEGER NOT NULL,
  "closedAt" TIMESTAMP(3),
  "catalog" JSONB NOT NULL,
  "roleRenames" JSONB NOT NULL DEFAULT '[]'
);

CREATE TABLE "Review" (
  "id" TEXT PRIMARY KEY,
  "periodId" TEXT NOT NULL REFERENCES "Period" ON DELETE RESTRICT ON UPDATE CASCADE,
  "personId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "reviewerId" TEXT REFERENCES "Person" ON DELETE SET NULL ON UPDATE CASCADE,
  "isNamed" BOOLEAN NOT NULL DEFAULT false,
  "role" TEXT NOT NULL,
  "assignedLevel" TEXT NOT NULL,
  "ratingMode" "RatingMode",
  "talkOpenedAt" TIMESTAMP(3),
  "agreement" TEXT NOT NULL DEFAULT ''
);

CREATE TABLE "SelfRead" (
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "readerId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  PRIMARY KEY ("reviewId","readerId")
);

CREATE TABLE "Rating" (
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "skillId" TEXT NOT NULL,
  "side" "Side" NOT NULL,
  "value" DOUBLE PRECISION,
  "cannotRate" BOOLEAN NOT NULL DEFAULT false,
  "note" TEXT NOT NULL DEFAULT '',
  "sentAt" TIMESTAMP(3),
  "authorId" TEXT REFERENCES "Person" ON DELETE SET NULL ON UPDATE CASCADE,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("reviewId","skillId","side")
);

CREATE TABLE "Sending" (
  "id" TEXT PRIMARY KEY,
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "side" "Side" NOT NULL,
  "authorId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "kind" "SendingKind" NOT NULL,
  "skills" INTEGER NOT NULL,
  "at" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "DraftRun" (
  "id" TEXT PRIMARY KEY,
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "side" "Side" NOT NULL,
  "authorId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "skillIds" TEXT[],
  "changedAt" TIMESTAMP(3) NOT NULL
);

CREATE TABLE "AdminUndo" (
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "skillId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "value" DOUBLE PRECISION,
  "note" TEXT NOT NULL,
  "sentAt" TIMESTAMP(3) NOT NULL,
  PRIMARY KEY ("reviewId","skillId")
);

CREATE TABLE "RatingChange" (
  "id" TEXT PRIMARY KEY,
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "skillId" TEXT NOT NULL,
  "side" "Side" NOT NULL,
  "actorId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "fromValue" DOUBLE PRECISION,
  "toValue" DOUBLE PRECISION,
  "reason" TEXT NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Reconsideration" (
  "id" TEXT PRIMARY KEY,
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "skillId" TEXT NOT NULL,
  "example" TEXT NOT NULL,
  "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "byAdmin" BOOLEAN NOT NULL DEFAULT false,
  "isAccepted" BOOLEAN,
  "reply" TEXT NOT NULL DEFAULT '',
  "closedAt" TIMESTAMP(3)
);

CREATE TABLE "IssuedResult" (
  "id" TEXT PRIMARY KEY,
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "number" INTEGER NOT NULL,
  "issuedById" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "content" JSONB NOT NULL
);

CREATE TABLE "ResultReceipt" (
  "resultId" TEXT PRIMARY KEY REFERENCES "IssuedResult" ON DELETE RESTRICT ON UPDATE CASCADE,
  "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "AuditEvent" (
  "id" TEXT PRIMARY KEY,
  "actorId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "action" "AuditAction" NOT NULL,
  "reviewId" TEXT REFERENCES "Review" ON DELETE SET NULL ON UPDATE CASCADE,
  "targetId" TEXT REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "fromReviewerId" TEXT REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "toReviewerId" TEXT REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "subject" TEXT,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "JobTitle" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "gradeId" TEXT,
  "position" INTEGER NOT NULL,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "Grade" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "expectedLevelId" TEXT,
  "position" INTEGER NOT NULL,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "Level" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "fromPoints" INTEGER NOT NULL,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "Stage" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "about" TEXT NOT NULL DEFAULT '',
  "position" INTEGER NOT NULL,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "ScaleStep" (
  "value" INTEGER PRIMARY KEY,
  "name" TEXT NOT NULL
);

CREATE TABLE "Role" (
  "minimum" INTEGER NOT NULL DEFAULT 40,
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "Skill" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "about" TEXT NOT NULL DEFAULT '',
  "stageId" TEXT NOT NULL REFERENCES "Stage" ON DELETE RESTRICT ON UPDATE CASCADE,
  "sourceBlock" TEXT NOT NULL DEFAULT '',
  "sourceName" TEXT NOT NULL DEFAULT '',
  "position" INTEGER NOT NULL,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "RoleSkill" (
  "roleId" TEXT NOT NULL REFERENCES "Role" ON DELETE RESTRICT ON UPDATE CASCADE,
  "skillId" TEXT NOT NULL REFERENCES "Skill" ON DELETE RESTRICT ON UPDATE CASCADE,
  "weight" DOUBLE PRECISION NOT NULL,
  "need" INTEGER NOT NULL,
  PRIMARY KEY ("roleId","skillId")
);

CREATE TABLE "RoleSkillWeight" (
  "roleId" TEXT NOT NULL REFERENCES "Role" ON DELETE RESTRICT ON UPDATE CASCADE,
  "skillId" TEXT NOT NULL REFERENCES "Skill" ON DELETE RESTRICT ON UPDATE CASCADE,
  "need" INTEGER NOT NULL,
  "weight" DOUBLE PRECISION NOT NULL,
  PRIMARY KEY ("roleId","skillId","need")
);

CREATE TABLE "Trash" (
  "id" TEXT PRIMARY KEY,
  "kind" TEXT NOT NULL,
  "refId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "data" JSONB NOT NULL,
  "actorId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "Product" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "deletedAt" TIMESTAMP(3)
);

CREATE TABLE "PersonProduct" (
  "personId" TEXT NOT NULL REFERENCES "Person" ON DELETE CASCADE ON UPDATE CASCADE,
  "productId" TEXT NOT NULL REFERENCES "Product" ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("personId","productId")
);

CREATE TABLE "SelfRevision" (
  "id" TEXT PRIMARY KEY,
  "seq" SERIAL NOT NULL,
  "reviewId" TEXT NOT NULL REFERENCES "Review" ON DELETE RESTRICT ON UPDATE RESTRICT,
  "ownerId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "kind" TEXT NOT NULL,
  "entries" JSONB NOT NULL,
  "sourceId" TEXT REFERENCES "SelfRevision" ON DELETE RESTRICT ON UPDATE RESTRICT,
  "requestId" TEXT,
  "sourceReviewId" TEXT REFERENCES "Review" ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestData" JSONB
);

CREATE TABLE "PeriodCheckpoint" (
  "id" TEXT PRIMARY KEY,
  "periodId" TEXT NOT NULL REFERENCES "Period" ON DELETE RESTRICT ON UPDATE RESTRICT,
  "actorId" TEXT NOT NULL REFERENCES "Person" ON DELETE RESTRICT ON UPDATE CASCADE,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "snapshot" JSONB NOT NULL
);
CREATE UNIQUE INDEX "Person_bookId_key" ON "Person"("bookId");
CREATE UNIQUE INDEX "Person_email_key" ON "Person"("email");
CREATE UNIQUE INDEX "Person_ssoSubject_key" ON "Person"("ssoSubject");
CREATE INDEX "PersonalSkill_personId_idx" ON "PersonalSkill"("personId");
CREATE UNIQUE INDEX "PasswordLink_tokenHash_key" ON "PasswordLink"("tokenHash");
CREATE INDEX "SignInFailure_changedAt_idx" ON "SignInFailure"("changedAt");
CREATE INDEX "SignInTry_addressHash_at_idx" ON "SignInTry"("addressHash", "at");
CREATE INDEX "SignInTry_at_idx" ON "SignInTry"("at");
CREATE UNIQUE INDEX "Session_samlRequestId_key" ON "Session"("samlRequestId");
CREATE INDEX "Session_personId_expiresAt_idx" ON "Session"("personId", "expiresAt");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");
CREATE UNIQUE INDEX "Period_code_key" ON "Period"("code");
CREATE INDEX "Review_reviewerId_idx" ON "Review"("reviewerId");
CREATE INDEX "Review_personId_idx" ON "Review"("personId");
CREATE UNIQUE INDEX "Review_periodId_personId_key" ON "Review"("periodId", "personId");
CREATE INDEX "Sending_reviewId_idx" ON "Sending"("reviewId");
CREATE INDEX "Sending_authorId_idx" ON "Sending"("authorId");
CREATE INDEX "Sending_at_idx" ON "Sending"("at");
CREATE INDEX "DraftRun_authorId_changedAt_idx" ON "DraftRun"("authorId", "changedAt");
CREATE INDEX "AdminUndo_authorId_idx" ON "AdminUndo"("authorId");
CREATE INDEX "RatingChange_reviewId_idx" ON "RatingChange"("reviewId");
CREATE INDEX "Reconsideration_reviewId_idx" ON "Reconsideration"("reviewId");
CREATE UNIQUE INDEX "IssuedResult_reviewId_number_key" ON "IssuedResult"("reviewId", "number");
CREATE INDEX "AuditEvent_at_idx" ON "AuditEvent"("at");
CREATE INDEX "AuditEvent_actorId_at_idx" ON "AuditEvent"("actorId", "at");
CREATE INDEX "AuditEvent_reviewId_at_idx" ON "AuditEvent"("reviewId", "at");
CREATE INDEX "AuditEvent_targetId_at_idx" ON "AuditEvent"("targetId", "at");
CREATE INDEX "Trash_actorId_idx" ON "Trash"("actorId");
CREATE INDEX "Trash_deletedAt_idx" ON "Trash"("deletedAt");
CREATE INDEX "Trash_kind_refId_idx" ON "Trash"("kind", "refId");
CREATE INDEX "PersonProduct_productId_idx" ON "PersonProduct"("productId");
CREATE UNIQUE INDEX "SelfRevision_seq_key" ON "SelfRevision"("seq");
CREATE INDEX "SelfRevision_reviewId_seq_idx" ON "SelfRevision"("reviewId", "seq");
CREATE INDEX "SelfRevision_ownerId_idx" ON "SelfRevision"("ownerId");
CREATE INDEX "SelfRevision_sourceId_idx" ON "SelfRevision"("sourceId");
CREATE INDEX "SelfRevision_sourceReviewId_idx" ON "SelfRevision"("sourceReviewId");
CREATE UNIQUE INDEX "SelfRevision_reviewId_requestId_key" ON "SelfRevision"("reviewId", "requestId");
CREATE INDEX "PeriodCheckpoint_periodId_at_idx" ON "PeriodCheckpoint"("periodId", "at");
CREATE INDEX "PeriodCheckpoint_actorId_idx" ON "PeriodCheckpoint"("actorId");
ALTER TABLE "Person" ADD FOREIGN KEY ("jobTitleId") REFERENCES "JobTitle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Person" ADD FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Person" ADD FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PersonalSkill" ADD FOREIGN KEY ("sharedSkillId") REFERENCES "Skill"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JobTitle" ADD FOREIGN KEY ("gradeId") REFERENCES "Grade"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Grade" ADD FOREIGN KEY ("expectedLevelId") REFERENCES "Level"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Domain constraints and immutable history.
ALTER TABLE "Installation" ADD CONSTRAINT "Installation_one_row" CHECK ("id" = 1);
ALTER TABLE "Person" ADD CONSTRAINT "Person_email_lower_case" CHECK ("email" = lower("email"));
ALTER TABLE "Review" ADD CONSTRAINT "Review_reviewer_is_another" CHECK ("reviewerId" <> "personId");
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_value_range" CHECK ("value" BETWEEN 0 AND 3);
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_cannot_rate_has_no_value" CHECK (NOT "cannotRate" OR ("value" IS NULL AND "side" <> 'SELF'));
ALTER TABLE "Rating" ADD CONSTRAINT "Rating_sent_is_filled" CHECK ("sentAt" IS NULL OR "value" IS NOT NULL OR ("cannotRate" AND btrim("note") <> ''));
ALTER TABLE "RoleSkill" ADD CONSTRAINT "RoleSkill_need_range" CHECK ("need" BETWEEN 0 AND 3);
ALTER TABLE "RoleSkill" ADD CONSTRAINT "RoleSkill_weight_range" CHECK ("weight" >= 0);
ALTER TABLE "Level" ADD CONSTRAINT "Level_from_range" CHECK ("fromPoints" BETWEEN 0 AND 1000);
ALTER TABLE "ScaleStep" ADD CONSTRAINT "ScaleStep_value_range" CHECK ("value" BETWEEN 0 AND 3);
ALTER TABLE "PersonalSkill" ADD CONSTRAINT "PersonalSkill_name_is_filled" CHECK (btrim("name") <> '');
ALTER TABLE "PersonalSkill" ADD CONSTRAINT "PersonalSkill_value_range" CHECK ("value" BETWEEN 0 AND 3);
ALTER TABLE "PersonalSkill" ADD CONSTRAINT "PersonalSkill_decision_has_time" CHECK (("decision" = 'PROPOSED') = ("decidedAt" IS NULL));
ALTER TABLE "PersonalSkill" ADD CONSTRAINT "PersonalSkill_shared_names_skill" CHECK (("decision" = 'SHARED') = ("sharedSkillId" IS NOT NULL));
ALTER TABLE "Role" ADD CONSTRAINT "Role_minimum_range" CHECK ("minimum" BETWEEN 0 AND 100);
ALTER TABLE "RoleSkillWeight" ADD CONSTRAINT "RoleSkillWeight_need_range" CHECK ("need" BETWEEN 1 AND 3);
ALTER TABLE "RoleSkillWeight" ADD CONSTRAINT "RoleSkillWeight_weight_nonnegative" CHECK ("weight" >= 0);
ALTER TABLE "SelfRevision" ADD CONSTRAINT "SelfRevision_kind" CHECK ("kind" IN ('start', 'edit', 'restore'));
ALTER TABLE "SelfRevision" ADD CONSTRAINT "SelfRevision_entries" CHECK (jsonb_typeof("entries") = 'array');
ALTER TABLE "SelfRevision" ADD CONSTRAINT "SelfRevision_source" CHECK (("sourceId" IS NULL OR "kind" = 'restore') AND ("sourceReviewId" IS NULL OR "kind" = 'edit'));
ALTER TABLE "AdminUndo" ADD CONSTRAINT "AdminUndo_value" CHECK ("value" BETWEEN 0 AND 3);
CREATE UNIQUE INDEX "Reconsideration_one_open" ON "Reconsideration" ("reviewId", "skillId", "byAdmin") WHERE "closedAt" IS NULL;
CREATE UNIQUE INDEX "Period_one_open" ON "Period" ((1)) WHERE "closedAt" IS NULL;
CREATE UNIQUE INDEX "Team_name_live" ON "Team" ("name") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Product_name_live" ON "Product" ("name") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Role_name_live" ON "Role" ("name") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Stage_name_live" ON "Stage" ("name") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Skill_name_live" ON "Skill" ("name") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "JobTitle_name_live" ON "JobTitle" ("name") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Grade_name_live" ON "Grade" ("name") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Level_points_live" ON "Level" ("fromPoints") WHERE "deletedAt" IS NULL;
CREATE UNIQUE INDEX "Level_name_live" ON "Level" ("name") WHERE "deletedAt" IS NULL;

CREATE FUNCTION "refuse_change"() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% is written once', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "Installation_written_once" BEFORE UPDATE OR DELETE ON "Installation" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "Installation_never_emptied" BEFORE TRUNCATE ON "Installation" FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "IssuedResult_written_once" BEFORE UPDATE OR DELETE ON "IssuedResult" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "IssuedResult_never_emptied" BEFORE TRUNCATE ON "IssuedResult" FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "RatingChange_written_once" BEFORE UPDATE OR DELETE ON "RatingChange" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "RatingChange_never_emptied" BEFORE TRUNCATE ON "RatingChange" FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "AuditEvent_written_once" BEFORE UPDATE OR DELETE ON "AuditEvent" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "AuditEvent_never_emptied" BEFORE TRUNCATE ON "AuditEvent" FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "Sending_written_once" BEFORE UPDATE OR DELETE ON "Sending" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "Sending_never_emptied" BEFORE TRUNCATE ON "Sending" FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "SelfRevision_written_once" BEFORE UPDATE OR DELETE ON "SelfRevision" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "SelfRevision_never_emptied" BEFORE TRUNCATE ON "SelfRevision" FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "PeriodCheckpoint_written_once" BEFORE UPDATE OR DELETE ON "PeriodCheckpoint" FOR EACH ROW EXECUTE FUNCTION "refuse_change"();
CREATE TRIGGER "PeriodCheckpoint_never_emptied" BEFORE TRUNCATE ON "PeriodCheckpoint" FOR EACH STATEMENT EXECUTE FUNCTION "refuse_change"();
