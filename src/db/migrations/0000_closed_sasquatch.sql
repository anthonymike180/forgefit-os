CREATE TABLE `account` (
	`id` text PRIMARY KEY NOT NULL,
	`accountId` text NOT NULL,
	`providerId` text NOT NULL,
	`userId` text NOT NULL,
	`accessToken` text,
	`refreshToken` text,
	`idToken` text,
	`accessTokenExpiresAt` integer,
	`refreshTokenExpiresAt` integer,
	`scope` text,
	`password` text,
	`createdAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updatedAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `assessments` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`member_id` text NOT NULL,
	`trainer_id` text,
	`recorded_by` text NOT NULL,
	`assessed_on` text NOT NULL,
	`weight_kg` real,
	`body_fat_pct` real,
	`muscle_mass_kg` real,
	`notes` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`trainer_id`) REFERENCES `trainer_profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_assessments_member_date` ON `assessments` (`member_id`,`assessed_on`);--> statement-breakpoint
CREATE TABLE `attendance_checkins` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`member_id` text NOT NULL,
	`membership_id` text,
	`credential_id` text,
	`decision` text NOT NULL,
	`denial_reason` text,
	`scanned_by` text,
	`idempotency_key` text NOT NULL,
	`checked_in_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`membership_id`) REFERENCES `member_memberships`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`credential_id`) REFERENCES `qr_credentials`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`scanned_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_attendance_idempotency` ON `attendance_checkins` (`organisation_id`,`idempotency_key`);--> statement-breakpoint
CREATE INDEX `idx_attendance_branch_time` ON `attendance_checkins` (`branch_id`,`checked_in_at`);--> statement-breakpoint
CREATE INDEX `idx_attendance_member_time` ON `attendance_checkins` (`member_id`,`checked_in_at`);--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text,
	`actor_user_id` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`member_id` text,
	`before_json` text,
	`after_json` text,
	`reason` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_audit_org_time` ON `audit_logs` (`organisation_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_entity` ON `audit_logs` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `idx_audit_actor_time` ON `audit_logs` (`actor_user_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_audit_member_time` ON `audit_logs` (`member_id`,`created_at`);--> statement-breakpoint
CREATE TABLE `branch_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_branch_assignments_user_branch` ON `branch_assignments` (`user_id`,`branch_id`);--> statement-breakpoint
CREATE INDEX `idx_branch_assignments_branch` ON `branch_assignments` (`branch_id`);--> statement-breakpoint
CREATE TABLE `branches` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`name` text NOT NULL,
	`code` text NOT NULL,
	`address` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_branches_org_code` ON `branches` (`organisation_id`,`code`);--> statement-breakpoint
CREATE INDEX `idx_branches_org_status` ON `branches` (`organisation_id`,`status`);--> statement-breakpoint
CREATE TABLE `class_bookings` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`session_id` text NOT NULL,
	`member_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`status` text DEFAULT 'confirmed' NOT NULL,
	`booked_by` text NOT NULL,
	`created_at` text NOT NULL,
	`status_changed_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`session_id`) REFERENCES `class_sessions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`booked_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_bookings_one_live_per_session_member` ON `class_bookings` (`session_id`,`member_id`) WHERE "class_bookings"."status" IN ('confirmed','waitlisted');--> statement-breakpoint
CREATE INDEX `idx_bookings_session_status_time` ON `class_bookings` (`session_id`,`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `idx_bookings_member_status` ON `class_bookings` (`member_id`,`status`);--> statement-breakpoint
CREATE TABLE `class_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`class_type_id` text NOT NULL,
	`trainer_id` text,
	`session_date` text NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text NOT NULL,
	`room_label` text,
	`capacity` integer NOT NULL,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`booked_count_cache` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`class_type_id`) REFERENCES `class_types`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`trainer_id`) REFERENCES `trainer_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_sessions_branch_date` ON `class_sessions` (`branch_id`,`session_date`,`starts_at`);--> statement-breakpoint
CREATE INDEX `idx_sessions_trainer_date` ON `class_sessions` (`trainer_id`,`session_date`);--> statement-breakpoint
CREATE TABLE `class_types` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`name` text NOT NULL,
	`duration_minutes` integer NOT NULL,
	`description` text,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE TABLE `equipment` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`name` text NOT NULL,
	`category` text,
	`location_label` text,
	`status` text DEFAULT 'in_service' NOT NULL,
	`purchased_on` text,
	`notes` text,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_equipment_branch_status` ON `equipment` (`branch_id`,`status`);--> statement-breakpoint
CREATE TABLE `inventory_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`product_id` text NOT NULL,
	`delta` integer NOT NULL,
	`type` text NOT NULL,
	`reason` text NOT NULL,
	`related_payment_id` text,
	`performed_by` text NOT NULL,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `retail_products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`performed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_inventory_product_time` ON `inventory_movements` (`product_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `lead_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`lead_id` text NOT NULL,
	`type` text NOT NULL,
	`outcome` text,
	`notes` text,
	`performed_by` text NOT NULL,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`performed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_lead_activities_lead_time` ON `lead_activities` (`lead_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `leads` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`full_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`source` text DEFAULT 'walk_in' NOT NULL,
	`interested_in` text,
	`status` text DEFAULT 'new' NOT NULL,
	`owner_user_id` text,
	`next_follow_up_at` text,
	`lost_reason` text,
	`converted_member_id` text,
	`consent_follow_up` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`owner_user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_leads_branch_status` ON `leads` (`branch_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_leads_org_phone` ON `leads` (`organisation_id`,`phone`);--> statement-breakpoint
CREATE INDEX `idx_leads_follow_up` ON `leads` (`next_follow_up_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_leads_converted_member` ON `leads` (`converted_member_id`) WHERE "leads"."converted_member_id" IS NOT NULL;--> statement-breakpoint
CREATE TABLE `maintenance_tickets` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`equipment_id` text NOT NULL,
	`reported_by` text NOT NULL,
	`issue` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`priority` text DEFAULT 'normal' NOT NULL,
	`resolved_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`equipment_id`) REFERENCES `equipment`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`reported_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_tickets_branch_status` ON `maintenance_tickets` (`branch_id`,`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `member_memberships` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`member_id` text NOT NULL,
	`plan_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`plan_name_snapshot` text NOT NULL,
	`duration_days_snapshot` integer NOT NULL,
	`price_minor_snapshot` integer NOT NULL,
	`currency_code` text DEFAULT 'NGN' NOT NULL,
	`starts_on` text NOT NULL,
	`ends_on` text NOT NULL,
	`lifecycle_status` text DEFAULT 'pending_payment' NOT NULL,
	`freeze_days_used` integer DEFAULT 0 NOT NULL,
	`source_payment_id` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`plan_id`) REFERENCES `membership_plans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_memberships_member_status` ON `member_memberships` (`member_id`,`lifecycle_status`);--> statement-breakpoint
CREATE INDEX `idx_memberships_ends_on` ON `member_memberships` (`ends_on`);--> statement-breakpoint
CREATE INDEX `idx_memberships_branch_status` ON `member_memberships` (`branch_id`,`lifecycle_status`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_memberships_one_live_per_member` ON `member_memberships` (`member_id`) WHERE "member_memberships"."lifecycle_status" IN ('active','frozen','suspended','pending_payment');--> statement-breakpoint
CREATE TABLE `members` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`home_branch_id` text NOT NULL,
	`user_id` text,
	`member_code` text NOT NULL,
	`full_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`date_of_birth` text,
	`emergency_contact_name` text,
	`emergency_contact_phone` text,
	`joined_on` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`home_branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_members_org_code` ON `members` (`organisation_id`,`member_code`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_members_user` ON `members` (`user_id`) WHERE "members"."user_id" IS NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_members_org_status` ON `members` (`organisation_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_members_org_phone` ON `members` (`organisation_id`,`phone`);--> statement-breakpoint
CREATE INDEX `idx_members_home_branch` ON `members` (`home_branch_id`,`status`);--> statement-breakpoint
CREATE TABLE `membership_events` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`member_membership_id` text NOT NULL,
	`member_id` text NOT NULL,
	`type` text NOT NULL,
	`delta_days` integer DEFAULT 0 NOT NULL,
	`before_ends_on` text,
	`after_ends_on` text,
	`reason` text NOT NULL,
	`performed_by` text NOT NULL,
	`related_payment_id` text,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_membership_id`) REFERENCES `member_memberships`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`performed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_membership_events_membership` ON `membership_events` (`member_membership_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `idx_membership_events_member` ON `membership_events` (`member_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `membership_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text,
	`name` text NOT NULL,
	`duration_days` integer NOT NULL,
	`price_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'NGN' NOT NULL,
	`freeze_allowance_days` integer DEFAULT 0 NOT NULL,
	`includes_classes` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_plans_org_active` ON `membership_plans` (`organisation_id`,`is_active`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`entity_ref` text,
	`read_at` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `idx_notifications_user_unread` ON `notifications` (`user_id`,`read_at`,`created_at`);--> statement-breakpoint
CREATE TABLE `org_settings` (
	`organisation_id` text NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	`updated_by` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_org_settings_key` ON `org_settings` (`organisation_id`,`key`);--> statement-breakpoint
CREATE TABLE `organisations` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`timezone` text DEFAULT 'Africa/Lagos' NOT NULL,
	`base_currency` text DEFAULT 'NGN' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `payment_records` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`member_id` text NOT NULL,
	`member_membership_id` text,
	`plan_id` text,
	`pt_package_id` text,
	`retail_product_id` text,
	`retail_qty` integer,
	`purpose` text DEFAULT 'membership' NOT NULL,
	`method` text DEFAULT 'cash' NOT NULL,
	`amount_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'NGN' NOT NULL,
	`status` text DEFAULT 'pending_verification' NOT NULL,
	`recorded_by` text NOT NULL,
	`recorded_at` text NOT NULL,
	`verified_by` text,
	`verified_at` text,
	`rejected_reason` text,
	`external_reference` text,
	`proof_note` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_membership_id`) REFERENCES `member_memberships`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`plan_id`) REFERENCES `membership_plans`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`recorded_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`verified_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_payments_branch_status` ON `payment_records` (`branch_id`,`status`,`recorded_at`);--> statement-breakpoint
CREATE INDEX `idx_payments_member_status` ON `payment_records` (`member_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_payments_verified_at` ON `payment_records` (`verified_at`);--> statement-breakpoint
CREATE TABLE `payment_reversals` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`payment_id` text NOT NULL,
	`type` text DEFAULT 'void' NOT NULL,
	`amount_minor` integer DEFAULT 0 NOT NULL,
	`reason` text NOT NULL,
	`performed_by` text NOT NULL,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`performed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_payment_reversals_payment` ON `payment_reversals` (`payment_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `pt_credit_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`pt_package_id` text NOT NULL,
	`delta` integer NOT NULL,
	`type` text NOT NULL,
	`pt_session_id` text,
	`reason` text NOT NULL,
	`performed_by` text NOT NULL,
	`occurred_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`pt_package_id`) REFERENCES `pt_packages`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`performed_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_pt_ledger_package_time` ON `pt_credit_ledger` (`pt_package_id`,`occurred_at`);--> statement-breakpoint
CREATE TABLE `pt_packages` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`member_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`name` text NOT NULL,
	`total_credits` integer NOT NULL,
	`price_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'NGN' NOT NULL,
	`purchased_payment_id` text,
	`trainer_id` text,
	`valid_from` text NOT NULL,
	`valid_until` text NOT NULL,
	`status` text DEFAULT 'pending_payment' NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`trainer_id`) REFERENCES `trainer_profiles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_pt_packages_member_status` ON `pt_packages` (`member_id`,`status`);--> statement-breakpoint
CREATE INDEX `idx_pt_packages_valid_until` ON `pt_packages` (`valid_until`);--> statement-breakpoint
CREATE TABLE `pt_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`member_id` text NOT NULL,
	`trainer_id` text NOT NULL,
	`pt_package_id` text NOT NULL,
	`scheduled_at` text,
	`completed_at` text,
	`status` text DEFAULT 'scheduled' NOT NULL,
	`credits_charged` integer DEFAULT 0 NOT NULL,
	`notes` text,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`trainer_id`) REFERENCES `trainer_profiles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pt_package_id`) REFERENCES `pt_packages`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_pt_sessions_trainer_time` ON `pt_sessions` (`trainer_id`,`scheduled_at`);--> statement-breakpoint
CREATE INDEX `idx_pt_sessions_member_status` ON `pt_sessions` (`member_id`,`status`);--> statement-breakpoint
CREATE TABLE `qr_credentials` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`member_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`issued_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`revoked_at` text,
	`last_used_at` text,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `qr_credentials_token_hash_unique` ON `qr_credentials` (`token_hash`);--> statement-breakpoint
CREATE INDEX `idx_qr_member_expiry` ON `qr_credentials` (`member_id`,`expires_at`);--> statement-breakpoint
CREATE TABLE `receipts` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`payment_id` text NOT NULL,
	`receipt_number` text NOT NULL,
	`issued_by` text NOT NULL,
	`issued_at` text NOT NULL,
	`is_void` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`payment_id`) REFERENCES `payment_records`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`issued_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `receipts_payment_id_unique` ON `receipts` (`payment_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `uq_receipts_org_number` ON `receipts` (`organisation_id`,`receipt_number`);--> statement-breakpoint
CREATE TABLE `retail_products` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text NOT NULL,
	`sku` text NOT NULL,
	`name` text NOT NULL,
	`price_minor` integer NOT NULL,
	`currency_code` text DEFAULT 'NGN' NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_retail_branch_sku` ON `retail_products` (`branch_id`,`sku`);--> statement-breakpoint
CREATE TABLE `retention_flags` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`member_id` text NOT NULL,
	`rule_code` text NOT NULL,
	`threshold_value` integer NOT NULL,
	`observed_facts` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`assigned_to` text,
	`reason` text,
	`evaluated_at` text NOT NULL,
	`resolved_at` text,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`assigned_to`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_retention_one_open_per_member_rule` ON `retention_flags` (`member_id`,`rule_code`) WHERE "retention_flags"."status" IN ('open','acknowledged');--> statement-breakpoint
CREATE INDEX `idx_retention_status_time` ON `retention_flags` (`organisation_id`,`status`,`evaluated_at`);--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_roles_org_code` ON `roles` (`organisation_id`,`code`);--> statement-breakpoint
CREATE TABLE `session` (
	`id` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL,
	`token` text NOT NULL,
	`createdAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updatedAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`ipAddress` text,
	`userAgent` text,
	`userId` text NOT NULL,
	FOREIGN KEY (`userId`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `session_token_unique` ON `session` (`token`);--> statement-breakpoint
CREATE TABLE `staff_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`phone` text,
	`job_title` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `staff_profiles_user_id_unique` ON `staff_profiles` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_staff_org_active` ON `staff_profiles` (`organisation_id`,`is_active`);--> statement-breakpoint
CREATE TABLE `staff_tasks` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`branch_id` text,
	`member_id` text,
	`lead_id` text,
	`retention_flag_id` text,
	`title` text NOT NULL,
	`details` text,
	`status` text DEFAULT 'open' NOT NULL,
	`assigned_to` text,
	`due_at` text,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`lead_id`) REFERENCES `leads`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`retention_flag_id`) REFERENCES `retention_flags`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`assigned_to`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_tasks_status_due` ON `staff_tasks` (`organisation_id`,`status`,`due_at`);--> statement-breakpoint
CREATE TABLE `trainer_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`trainer_id` text NOT NULL,
	`member_id` text NOT NULL,
	`assigned_by` text NOT NULL,
	`starts_at` text NOT NULL,
	`ends_at` text,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`trainer_id`) REFERENCES `trainer_profiles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`member_id`) REFERENCES `members`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`assigned_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uq_trainer_assignment_open` ON `trainer_assignments` (`trainer_id`,`member_id`) WHERE "trainer_assignments"."ends_at" IS NULL;--> statement-breakpoint
CREATE INDEX `idx_trainer_assignments_member` ON `trainer_assignments` (`member_id`);--> statement-breakpoint
CREATE TABLE `trainer_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`display_name` text NOT NULL,
	`specialisations` text,
	`is_active` integer DEFAULT true NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `trainer_profiles_user_id_unique` ON `trainer_profiles` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_trainers_org_active` ON `trainer_profiles` (`organisation_id`,`is_active`);--> statement-breakpoint
CREATE TABLE `user` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`emailVerified` integer DEFAULT false NOT NULL,
	`image` text,
	`createdAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updatedAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_email_unique` ON `user` (`email`);--> statement-breakpoint
CREATE TABLE `user_roles` (
	`id` text PRIMARY KEY NOT NULL,
	`organisation_id` text NOT NULL,
	`user_id` text NOT NULL,
	`role_id` text NOT NULL,
	`branch_id` text,
	`granted_by` text,
	`created_at` text NOT NULL,
	FOREIGN KEY (`organisation_id`) REFERENCES `organisations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`branch_id`) REFERENCES `branches`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`granted_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `idx_user_roles_user` ON `user_roles` (`user_id`);--> statement-breakpoint
CREATE INDEX `idx_user_roles_branch` ON `user_roles` (`branch_id`);--> statement-breakpoint
CREATE TABLE `verification` (
	`id` text PRIMARY KEY NOT NULL,
	`identifier` text NOT NULL,
	`value` text NOT NULL,
	`expiresAt` integer NOT NULL,
	`createdAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL,
	`updatedAt` integer DEFAULT (cast(unixepoch('subsec') * 1000 as integer)) NOT NULL
);
