CREATE TABLE "inbox" (
	"consumer" text NOT NULL,
	"event_id" uuid NOT NULL,
	"type" text NOT NULL,
	"processed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "inbox_consumer_event_id_pk" PRIMARY KEY("consumer","event_id")
);
--> statement-breakpoint
CREATE TABLE "outbox" (
	"event_id" uuid PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"exchange" text NOT NULL,
	"envelope" jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"lease_token" uuid,
	"lease_until" timestamp with time zone,
	"available_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "parses" (
	"id" uuid PRIMARY KEY NOT NULL,
	"raw_id" uuid NOT NULL,
	"raw_revision" integer NOT NULL,
	"attempt" integer NOT NULL,
	"text_sha256" text NOT NULL,
	"source" jsonb NOT NULL,
	"status" text NOT NULL,
	"failure_code" text,
	"format_version" integer NOT NULL,
	"prompt_version" integer NOT NULL,
	"model" text NOT NULL,
	"effort" text NOT NULL,
	"allow_reuse" boolean DEFAULT true NOT NULL,
	"llm_job_id" text,
	"reused_from" uuid,
	"answer" jsonb,
	"vacancy" jsonb,
	"apply_form" jsonb,
	"report" jsonb,
	"url" text,
	"url_key" text,
	"prompt_tokens" integer,
	"completion_tokens" integer,
	"created_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp (3) with time zone,
	"finished_at" timestamp (3) with time zone,
	CONSTRAINT "parses_status" CHECK ("parses"."status" in ('queued', 'running', 'succeeded', 'failed'))
);
--> statement-breakpoint
CREATE TABLE "skill_terms" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"updated_at" timestamp (3) with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "skill_terms_kind" CHECK ("skill_terms"."kind" in ('technology', 'keyword'))
);
--> statement-breakpoint
CREATE INDEX "outbox_pending_idx" ON "outbox" USING btree ("available_at","created_at") WHERE "outbox"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "outbox_published_idx" ON "outbox" USING btree ("published_at") WHERE "outbox"."status" = 'published';--> statement-breakpoint
CREATE UNIQUE INDEX "parses_raw_revision_attempt_idx" ON "parses" USING btree ("raw_id","raw_revision","attempt");--> statement-breakpoint
CREATE INDEX "parses_reuse_idx" ON "parses" USING btree ("text_sha256","prompt_version","format_version","model");--> statement-breakpoint
CREATE INDEX "skill_terms_name_idx" ON "skill_terms" USING btree ("name");