CREATE TABLE `guard_audit` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`room` text NOT NULL,
	`role` text NOT NULL,
	`actor` text NOT NULL,
	`verb` text NOT NULL,
	`version` integer NOT NULL,
	`stamp` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `reads_room` ON `guard_audit` (`room`,`id`);--> statement-breakpoint
CREATE INDEX `reads_stamp` ON `guard_audit` (`stamp`);--> statement-breakpoint
CREATE TABLE `guard_rooms` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`version` integer NOT NULL,
	`state` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `guard_rooms_owner_unique` ON `guard_rooms` (`owner`);--> statement-breakpoint
CREATE INDEX `rooms_expiry` ON `guard_rooms` (`expires`);--> statement-breakpoint
CREATE TABLE `guard_seats` (
	`key` text PRIMARY KEY NOT NULL,
	`room` text NOT NULL,
	`role` text NOT NULL,
	`uid` text,
	`until` integer NOT NULL,
	`seen` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `seats_room` ON `guard_seats` (`room`);--> statement-breakpoint
CREATE INDEX `seats_expiry` ON `guard_seats` (`until`);