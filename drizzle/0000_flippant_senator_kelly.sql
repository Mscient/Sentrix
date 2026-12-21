CREATE TABLE `screens` (
	`presenter` text PRIMARY KEY NOT NULL,
	`phone` text NOT NULL,
	`analyst` text NOT NULL,
	`seq` integer NOT NULL,
	`phoneFrame` text NOT NULL,
	`bankFrame` text NOT NULL,
	`tap` text,
	`expires` integer NOT NULL,
	`phoneSeen` integer,
	`bankSeen` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `screens_phone_unique` ON `screens` (`phone`);--> statement-breakpoint
CREATE UNIQUE INDEX `screens_analyst_unique` ON `screens` (`analyst`);--> statement-breakpoint
CREATE INDEX `display_expiry` ON `screens` (`expires`);