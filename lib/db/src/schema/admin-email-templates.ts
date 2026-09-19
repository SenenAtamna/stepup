import { createInsertSchema } from "drizzle-zod";
import { pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { z } from "zod/v4";

export const adminEmailTemplatesTable = pgTable(
  "admin_email_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    adminId: uuid("admin_id").notNull(),
    name: text("name").notNull(),
    subject: text("subject").notNull(),
    content: text("content").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => ({
    adminNameUnique: unique("admin_email_templates_admin_name_key").on(
      table.adminId,
      table.name,
    ),
  }),
);

export const insertAdminEmailTemplateSchema = createInsertSchema(
  adminEmailTemplatesTable,
).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export type InsertAdminEmailTemplate = z.infer<typeof insertAdminEmailTemplateSchema>;
export type AdminEmailTemplate = typeof adminEmailTemplatesTable.$inferSelect;