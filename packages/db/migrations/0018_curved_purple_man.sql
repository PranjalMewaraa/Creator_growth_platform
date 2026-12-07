CREATE TABLE "source_videos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"storage_key" text NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"status" text DEFAULT 'uploading' NOT NULL,
	"error" text,
	"duration_seconds" real,
	"width" integer,
	"height" integer,
	"has_audio" boolean,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "source_videos_status" CHECK ("source_videos"."status" IN ('uploading', 'uploaded', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "source_videos" ADD CONSTRAINT "source_videos_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "source_videos_storage_key" ON "source_videos" USING btree ("storage_key");