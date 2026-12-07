CREATE TABLE "caption_tracks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source_video_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"origin" text NOT NULL,
	"language" text,
	"words" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"cues" jsonb NOT NULL,
	"job_id" uuid,
	"burned_key" text,
	"burn_job_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "caption_tracks_origin" CHECK ("caption_tracks"."origin" IN ('transcript', 'edit'))
);
--> statement-breakpoint
ALTER TABLE "source_videos" ADD COLUMN "captions_job_id" uuid;--> statement-breakpoint
ALTER TABLE "caption_tracks" ADD CONSTRAINT "caption_tracks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caption_tracks" ADD CONSTRAINT "caption_tracks_source_video_id_source_videos_id_fk" FOREIGN KEY ("source_video_id") REFERENCES "public"."source_videos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caption_tracks" ADD CONSTRAINT "caption_tracks_job_id_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "caption_tracks" ADD CONSTRAINT "caption_tracks_burn_job_id_jobs_id_fk" FOREIGN KEY ("burn_job_id") REFERENCES "public"."jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "caption_tracks_video_version" ON "caption_tracks" USING btree ("source_video_id","version");