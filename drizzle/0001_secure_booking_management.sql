ALTER TABLE `bookings` ADD `management_token_hash` text;
--> statement-breakpoint
ALTER TABLE `bookings` ADD `updated_at` text;
--> statement-breakpoint
CREATE INDEX `bookings_management_token_hash_idx` ON `bookings` (`management_token_hash`);
