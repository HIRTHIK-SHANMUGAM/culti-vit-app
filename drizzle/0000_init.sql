CREATE TABLE `agent_activities` (
	`id` text PRIMARY KEY NOT NULL,
	`task_id` text NOT NULL,
	`agent_key` text NOT NULL,
	`task` text NOT NULL,
	`related_type` text,
	`related_id` text,
	`started_at` text NOT NULL,
	`completed_at` text,
	`result` text,
	`status` text NOT NULL,
	`requires_approval` integer DEFAULT false NOT NULL,
	`approval_id` text
);
--> statement-breakpoint
CREATE INDEX `agent_act_idx` ON `agent_activities` (`agent_key`,`started_at`);--> statement-breakpoint
CREATE TABLE `approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`action_type` text NOT NULL,
	`title` text NOT NULL,
	`related_type` text,
	`related_id` text,
	`requested_by` text NOT NULL,
	`requested_by_type` text NOT NULL,
	`agent_key` text,
	`payload` text NOT NULL,
	`supporting` text,
	`status` text NOT NULL,
	`decided_by` text,
	`decided_at` text,
	`notes` text,
	`result_ref` text,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`actor` text NOT NULL,
	`actor_type` text NOT NULL,
	`action` text NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text,
	`before` text,
	`after` text,
	`note` text,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audit_at_idx` ON `audit_logs` (`at`);--> statement-breakpoint
CREATE TABLE `batch_inputs` (
	`id` text PRIMARY KEY NOT NULL,
	`batch_id` text NOT NULL,
	`lot_id` text NOT NULL,
	`qty_kg` real NOT NULL,
	`unit_cost` real NOT NULL,
	FOREIGN KEY (`batch_id`) REFERENCES `production_batches`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`lot_id`) REFERENCES `inventory_lots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `buyers` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`organization` text NOT NULL,
	`contact_name` text,
	`phone` text,
	`email` text,
	`address` text,
	`status` text DEFAULT 'active' NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `call_records` (
	`id` text PRIMARY KEY NOT NULL,
	`farmer_id` text,
	`phone` text NOT NULL,
	`caller_name` text,
	`started_at` text NOT NULL,
	`duration_sec` integer DEFAULT 0 NOT NULL,
	`status` text NOT NULL,
	`is_new_user` integer DEFAULT false NOT NULL,
	`transcript` text,
	`summary` text,
	`extracted` text,
	`account_result` text,
	`review_status` text DEFAULT 'not_required' NOT NULL,
	`is_simulated` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `collection_assignments` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`allocation_id` text,
	`farmer_id` text NOT NULL,
	`farm_id` text,
	`operator_id` text,
	`vehicle_id` text,
	`scheduled_date` text NOT NULL,
	`scheduled_time` text NOT NULL,
	`expected_qty_kg` real NOT NULL,
	`destination` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `procurement_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`allocation_id`) REFERENCES `order_allocations`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`operator_id`) REFERENCES `operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`vehicle_id`) REFERENCES `vehicles`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `collection_records` (
	`id` text PRIMARY KEY NOT NULL,
	`assignment_id` text NOT NULL,
	`order_id` text NOT NULL,
	`farmer_id` text NOT NULL,
	`material_type_id` text NOT NULL,
	`arrival_at` text NOT NULL,
	`completed_at` text NOT NULL,
	`expected_qty_kg` real NOT NULL,
	`gross_kg` real NOT NULL,
	`tare_kg` real NOT NULL,
	`net_kg` real NOT NULL,
	`accepted_kg` real NOT NULL,
	`rejected_kg` real NOT NULL,
	`moisture_pct` real,
	`quality_status` text NOT NULL,
	`farmer_confirmed` integer DEFAULT false NOT NULL,
	`agreed_rate` real NOT NULL,
	`notes` text,
	`receipt_no` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`assignment_id`) REFERENCES `collection_assignments`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `procurement_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `crop_records` (
	`id` text PRIMARY KEY NOT NULL,
	`farmer_id` text NOT NULL,
	`parcel_id` text,
	`crop_type` text NOT NULL,
	`material_type_id` text,
	`cultivated_area_acres` real NOT NULL,
	`sowing_date` text,
	`harvest_start` text,
	`harvest_end` text,
	`estimated_biomass_kg` real NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`parcel_id`) REFERENCES `land_parcels`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `events` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`detail` text,
	`link` text,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `events_at_idx` ON `events` (`at`);--> statement-breakpoint
CREATE TABLE `exception_comments` (
	`id` text PRIMARY KEY NOT NULL,
	`exception_id` text NOT NULL,
	`author` text NOT NULL,
	`body` text NOT NULL,
	`kind` text DEFAULT 'comment' NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`exception_id`) REFERENCES `exceptions`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `exceptions` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`severity` text NOT NULL,
	`related_type` text,
	`related_id` text,
	`description` text NOT NULL,
	`evidence` text,
	`assigned_to` text,
	`created_at` text NOT NULL,
	`due_date` text,
	`status` text NOT NULL,
	`resolution_notes` text,
	`source` text DEFAULT 'system' NOT NULL,
	`rule_key` text
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` text PRIMARY KEY NOT NULL,
	`category` text NOT NULL,
	`related_type` text,
	`related_id` text,
	`amount` real NOT NULL,
	`date` text NOT NULL,
	`description` text NOT NULL,
	`is_estimate` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `farmer_ledger` (
	`id` text PRIMARY KEY NOT NULL,
	`farmer_id` text NOT NULL,
	`type` text NOT NULL,
	`collection_id` text,
	`order_id` text,
	`amount` real NOT NULL,
	`direction` text DEFAULT 'credit' NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`reference` text NOT NULL,
	`note` text,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `ledger_farmer_idx` ON `farmer_ledger` (`farmer_id`);--> statement-breakpoint
CREATE TABLE `farmers` (
	`id` text PRIMARY KEY NOT NULL,
	`full_name` text NOT NULL,
	`phone` text NOT NULL,
	`email` text,
	`address` text,
	`state` text NOT NULL,
	`district` text NOT NULL,
	`taluk` text NOT NULL,
	`village` text NOT NULL,
	`lat` real,
	`lng` real,
	`registered_at` text NOT NULL,
	`account_status` text DEFAULT 'active' NOT NULL,
	`registration_source` text NOT NULL,
	`verification_status` text DEFAULT 'unverified' NOT NULL,
	`notes` text,
	`is_demo` integer DEFAULT true NOT NULL,
	`updated_at` text
);
--> statement-breakpoint
CREATE INDEX `farmers_phone_idx` ON `farmers` (`phone`);--> statement-breakpoint
CREATE TABLE `farms` (
	`id` text PRIMARY KEY NOT NULL,
	`farmer_id` text NOT NULL,
	`name` text NOT NULL,
	`village` text NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	`total_area_acres` real NOT NULL,
	`cultivated_area_acres` real NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `inventory_lots` (
	`id` text PRIMARY KEY NOT NULL,
	`material_type_id` text NOT NULL,
	`collection_id` text,
	`farmer_id` text,
	`order_id` text,
	`received_kg` real NOT NULL,
	`available_kg` real NOT NULL,
	`reserved_kg` real DEFAULT 0 NOT NULL,
	`consumed_kg` real DEFAULT 0 NOT NULL,
	`adjusted_kg` real DEFAULT 0 NOT NULL,
	`unit_cost` real NOT NULL,
	`received_at` text NOT NULL,
	`status` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`collection_id`) REFERENCES `collection_records`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`order_id`) REFERENCES `procurement_orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `land_parcels` (
	`id` text PRIMARY KEY NOT NULL,
	`farmer_id` text NOT NULL,
	`farm_id` text,
	`registry_record_id` text,
	`survey_number` text NOT NULL,
	`subdivision` text,
	`state` text NOT NULL,
	`district` text NOT NULL,
	`taluk` text NOT NULL,
	`village` text NOT NULL,
	`registered_area_acres` real,
	`registry_area_acres` real,
	`declared_area_acres` real,
	`cultivated_area_acres` real,
	`landholder_name` text,
	`boundary` text,
	`centroid_lat` real,
	`centroid_lng` real,
	`data_source` text NOT NULL,
	`verification_status` text NOT NULL,
	`farmer_confirmed` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`registry_record_id`) REFERENCES `registry_records`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `machine_downtime` (
	`id` text PRIMARY KEY NOT NULL,
	`machine_id` text NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`reason` text NOT NULL,
	`hours` real,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `machine_shifts` (
	`id` text PRIMARY KEY NOT NULL,
	`operator_id` text NOT NULL,
	`machine_id` text NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`status` text NOT NULL,
	`issues` text,
	`handover_notes` text,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`operator_id`) REFERENCES `operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `machines` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`location` text NOT NULL,
	`type` text NOT NULL,
	`installed_at` text NOT NULL,
	`status` text NOT NULL,
	`operating_hours` real NOT NULL,
	`service_interval_hours` real NOT NULL,
	`last_service_hours` real NOT NULL,
	`last_service_date` text,
	`acquisition_cost` real NOT NULL,
	`installation_cost` real NOT NULL,
	`salvage_value` real DEFAULT 0 NOT NULL,
	`useful_life_hours` real NOT NULL,
	`depreciation_method` text DEFAULT 'straight_line_hours' NOT NULL,
	`notes` text,
	`is_demo` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `maintenance_records` (
	`id` text PRIMARY KEY NOT NULL,
	`machine_id` text NOT NULL,
	`task` text NOT NULL,
	`type` text NOT NULL,
	`scheduled_date` text,
	`due_hours` real,
	`completed_at` text,
	`responsible` text,
	`cost` real,
	`status` text NOT NULL,
	`notes` text,
	`source` text DEFAULT 'manual' NOT NULL,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `material_types` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`unit` text DEFAULT 'kg' NOT NULL,
	`description` text,
	`active` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`title` text NOT NULL,
	`body` text,
	`link` text,
	`severity` text DEFAULT 'info' NOT NULL,
	`read` integer DEFAULT false NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `operators` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`phone` text NOT NULL,
	`roles` text NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`location` text NOT NULL,
	`skills` text,
	`joined_at` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `order_allocations` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`farmer_id` text NOT NULL,
	`farm_id` text,
	`allocated_qty_kg` real NOT NULL,
	`accepted_qty_kg` real DEFAULT 0 NOT NULL,
	`delivered_qty_kg` real DEFAULT 0 NOT NULL,
	`agreed_rate` real NOT NULL,
	`est_collection_date` text,
	`status` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `procurement_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `order_events` (
	`id` text PRIMARY KEY NOT NULL,
	`order_id` text NOT NULL,
	`status` text NOT NULL,
	`note` text,
	`actor` text NOT NULL,
	`at` text NOT NULL,
	FOREIGN KEY (`order_id`) REFERENCES `procurement_orders`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `payments` (
	`id` text PRIMARY KEY NOT NULL,
	`party_type` text NOT NULL,
	`party_id` text NOT NULL,
	`sales_order_id` text,
	`amount` real NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`method` text DEFAULT 'bank_transfer' NOT NULL,
	`reference` text NOT NULL,
	`reconciled` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `price_history` (
	`id` text PRIMARY KEY NOT NULL,
	`entity_type` text NOT NULL,
	`entity_id` text NOT NULL,
	`field` text NOT NULL,
	`old_value` real,
	`new_value` real,
	`reason` text,
	`approved_by` text NOT NULL,
	`changed_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `price_rates` (
	`id` text PRIMARY KEY NOT NULL,
	`material_type_id` text NOT NULL,
	`region` text DEFAULT 'All regions' NOT NULL,
	`base_rate` real NOT NULL,
	`quality_adj` real DEFAULT 0 NOT NULL,
	`transport_adj` real DEFAULT 0 NOT NULL,
	`approved_rate` real NOT NULL,
	`effective_date` text NOT NULL,
	`expiry_date` text,
	`status` text NOT NULL,
	`approved_by` text,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `procurement_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`material_type_id` text NOT NULL,
	`required_qty_kg` real NOT NULL,
	`order_date` text NOT NULL,
	`required_date` text NOT NULL,
	`status` text NOT NULL,
	`target_rate` real NOT NULL,
	`priority` text DEFAULT 'normal' NOT NULL,
	`notes` text,
	`created_by` text NOT NULL,
	`source` text DEFAULT 'manual' NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `product_lots` (
	`id` text PRIMARY KEY NOT NULL,
	`product_id` text NOT NULL,
	`batch_id` text NOT NULL,
	`manufactured_qty` real NOT NULL,
	`available_qty` real NOT NULL,
	`unit_cost` real NOT NULL,
	`cost_complete` integer DEFAULT true NOT NULL,
	`manufactured_at` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`batch_id`) REFERENCES `production_batches`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `production_batches` (
	`id` text PRIMARY KEY NOT NULL,
	`machine_id` text NOT NULL,
	`operator_id` text NOT NULL,
	`shift_id` text,
	`product_id` text NOT NULL,
	`input_qty_kg` real NOT NULL,
	`start_at` text NOT NULL,
	`end_at` text,
	`output_qty` real,
	`status` text NOT NULL,
	`transport_cost` real,
	`labour_cost` real,
	`electricity_kwh` real,
	`electricity_cost` real,
	`consumables_cost` real,
	`other_cost` real,
	`notes` text,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`operator_id`) REFERENCES `operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`shift_id`) REFERENCES `machine_shifts`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`unit` text NOT NULL,
	`description` text,
	`production_method` text,
	`machine_type` text,
	`expected_yield_pct` real,
	`target_price` real NOT NULL,
	`status` text DEFAULT 'active' NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE `quality_inspections` (
	`id` text PRIMARY KEY NOT NULL,
	`collection_id` text,
	`lot_id` text,
	`material_type_id` text NOT NULL,
	`results` text NOT NULL,
	`result` text NOT NULL,
	`inspector` text NOT NULL,
	`notes` text,
	`inspected_at` text NOT NULL,
	FOREIGN KEY (`collection_id`) REFERENCES `collection_records`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `quality_parameters` (
	`id` text PRIMARY KEY NOT NULL,
	`material_type_id` text NOT NULL,
	`name` text NOT NULL,
	`unit` text,
	`min_value` real,
	`max_value` real,
	`required` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `registry_records` (
	`id` text PRIMARY KEY NOT NULL,
	`record_ref` text NOT NULL,
	`state` text NOT NULL,
	`district` text NOT NULL,
	`taluk` text NOT NULL,
	`village` text NOT NULL,
	`survey_number` text NOT NULL,
	`subdivision` text,
	`recorded_area_acres` real NOT NULL,
	`holder_name` text NOT NULL,
	`land_use` text,
	`boundary` text NOT NULL,
	`centroid_lat` real NOT NULL,
	`centroid_lng` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sales_order_items` (
	`id` text PRIMARY KEY NOT NULL,
	`sales_order_id` text NOT NULL,
	`product_id` text NOT NULL,
	`product_lot_id` text NOT NULL,
	`qty` real NOT NULL,
	`unit_price` real NOT NULL,
	`line_total` real NOT NULL,
	`unit_cost` real NOT NULL,
	FOREIGN KEY (`sales_order_id`) REFERENCES `sales_orders`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`product_lot_id`) REFERENCES `product_lots`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sales_orders` (
	`id` text PRIMARY KEY NOT NULL,
	`buyer_id` text NOT NULL,
	`order_date` text NOT NULL,
	`expected_delivery` text,
	`status` text NOT NULL,
	`invoice_ref` text,
	`invoice_status` text DEFAULT 'not_invoiced' NOT NULL,
	`payment_status` text DEFAULT 'unpaid' NOT NULL,
	`notes` text,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`buyer_id`) REFERENCES `buyers`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sensor_readings` (
	`id` text PRIMARY KEY NOT NULL,
	`sensor_id` text NOT NULL,
	`machine_id` text NOT NULL,
	`value` real NOT NULL,
	`recorded_at` text NOT NULL,
	`source` text DEFAULT 'simulator' NOT NULL,
	`is_simulated` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`sensor_id`) REFERENCES `sensors`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sensor_read_idx` ON `sensor_readings` (`sensor_id`,`recorded_at`);--> statement-breakpoint
CREATE TABLE `sensors` (
	`id` text PRIMARY KEY NOT NULL,
	`machine_id` text NOT NULL,
	`type` text NOT NULL,
	`label` text NOT NULL,
	`unit` text NOT NULL,
	`warn_min` real,
	`warn_max` real,
	`connection` text DEFAULT 'simulated' NOT NULL,
	FOREIGN KEY (`machine_id`) REFERENCES `machines`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `sequences` (
	`prefix` text PRIMARY KEY NOT NULL,
	`value` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text
);
--> statement-breakpoint
CREATE TABLE `spare_parts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`machine_compat` text NOT NULL,
	`qty` real NOT NULL,
	`reorder_level` real NOT NULL,
	`unit_cost` real NOT NULL,
	`last_replaced_at` text
);
--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` text PRIMARY KEY NOT NULL,
	`lot_type` text NOT NULL,
	`lot_id` text NOT NULL,
	`type` text NOT NULL,
	`qty` real NOT NULL,
	`ref_type` text,
	`ref_id` text,
	`reason` text,
	`actor` text NOT NULL,
	`at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `stock_lot_idx` ON `stock_movements` (`lot_id`);--> statement-breakpoint
CREATE TABLE `supplier_contracts` (
	`id` text PRIMARY KEY NOT NULL,
	`farmer_id` text NOT NULL,
	`material_type_id` text NOT NULL,
	`base_rate` real NOT NULL,
	`effective_date` text NOT NULL,
	`expiry_date` text NOT NULL,
	`min_qty_kg` real,
	`max_qty_kg` real,
	`quality_adjustments` text,
	`terms` text,
	`status` text NOT NULL,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`farmer_id`) REFERENCES `farmers`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`material_type_id`) REFERENCES `material_types`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`password_hash` text NOT NULL,
	`role` text NOT NULL,
	`title` text,
	`status` text DEFAULT 'active' NOT NULL,
	`created_at` text NOT NULL,
	`last_login_at` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);--> statement-breakpoint
CREATE TABLE `vehicles` (
	`id` text PRIMARY KEY NOT NULL,
	`reg_number` text NOT NULL,
	`type` text NOT NULL,
	`capacity_kg` real NOT NULL,
	`status` text DEFAULT 'available' NOT NULL,
	`home_operator_id` text,
	`is_demo` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`home_operator_id`) REFERENCES `operators`(`id`) ON UPDATE no action ON DELETE no action
);
