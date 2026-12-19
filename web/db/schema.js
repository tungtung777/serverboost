import {
  pgTable,
  text,
  boolean,
  timestamp,
  integer,
  numeric,
  jsonb,
  bigserial,
  uuid,
  index,
  unique,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ───────────── Better Auth ─────────────
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  role: text("role").default("customer").notNull(), // admin | staff | customer
  tier: text("tier").default("member").notNull(), // member | vip | vvip
  discordId: text("discord_id"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// ───────────── ตั้งค่ากลาง (ต้นทุน ฯลฯ) ─────────────
// key/value เช่น { frame_cost_with_nitro: 28, frame_cost_without_nitro: 33 }
export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ต้นทุนต่อ SKU (override ค่า default) — 1 SKU มีต้นทุนมี/ไม่มี Nitro
export const skuCosts = pgTable("sku_costs", {
  skuId: text("sku_id").primaryKey(),
  collectionId: text("collection_id"),
  name: text("name"),
  units: integer("units").default(1).notNull(),
  costWithNitro: numeric("cost_with_nitro", { precision: 10, scale: 2 }),
  costWithoutNitro: numeric("cost_without_nitro", { precision: 10, scale: 2 }),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ───────────── คำสั่งจากเว็บไปบอท (job queue) ─────────────
export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    type: text("type").notNull(), // เช่น announce.collection, sync.shop, reply.ticket
    payload: jsonb("payload").default({}).notNull(),
    status: text("status").default("queued").notNull(), // queued | running | done | failed
    result: jsonb("result"),
    error: text("error"),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
  },
  (t) => [index("jobs_status_idx").on(t.status, t.createdAt)],
);

// ───────────── audit log ─────────────
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    userId: text("user_id"),
    userEmail: text("user_email"),
    action: text("action").notNull(), // เช่น cost.update, settings.update, job.create
    entity: text("entity"),
    entityId: text("entity_id"),
    detail: jsonb("detail"),
    ip: text("ip"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("audit_logs_created_idx").on(t.createdAt)],
);

// ───────────── คำสั่งซื้อ (ย้ายเข้าทีละส่วน) ─────────────
export const orders = pgTable(
  "orders",
  {
    id: text("id").primaryKey(),
    service: text("service").notNull(), // shop | game | robux | uid | melody ...
    status: text("status").notNull(), // pending | paid | done | cancelled
    title: text("title"),
    customerId: text("customer_id"),
    customerName: text("customer_name"),
    amount: numeric("amount", { precision: 12, scale: 2 }),
    payload: jsonb("payload").default({}).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("orders_service_status_idx").on(t.service, t.status)],
);

// ───────────── คิวของที่ต้อง sync กับ json เดิม (กันข้อมูลชนกันตอนย้าย) ─────────────
export const legacySync = pgTable(
  "legacy_sync",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    source: text("source").notNull(), // เช่น discord_shop.json, customer_wallet.json
    direction: text("direction").notNull(), // web_to_bot | bot_to_web
    status: text("status").default("pending").notNull(),
    payload: jsonb("payload"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("legacy_sync_source_status").on(t.source, t.status)],
);

// ───────────── สินค้า (หน้าร้านลูกค้า) ─────────────
export const products = pgTable(
  "products",
  {
    id: text("id").primaryKey(),
    sku: text("sku"),
    name: text("name").notNull(),
    collection: text("collection"),
    kind: text("kind"),
    price: numeric("price", { precision: 10, scale: 2 }),
    priceNitro: numeric("price_nitro", { precision: 10, scale: 2 }),
    priceMail: numeric("price_mail", { precision: 10, scale: 2 }),
    priceMailNitro: numeric("price_mail_nitro", { precision: 10, scale: 2 }),
    priceGift: numeric("price_gift", { precision: 10, scale: 2 }),
    imageUrl: text("image_url"),
    videoUrl: text("video_url"),
    stock: integer("stock"),
    active: boolean("active").default(true).notNull(),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("products_collection_idx").on(t.collection)],
);

// ───────────── แบนเนอร์ (โปรโมชั่น) ─────────────
export const banners = pgTable(
  "banners",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    subtitle: text("subtitle"),
    imageUrl: text("image_url"),
    linkUrl: text("link_url"),
    active: boolean("active").default(true).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("banners_active_sort_idx").on(t.active, t.sortOrder)],
);

export const DEFAULT_SETTINGS = {
  frame_cost_with_nitro: 28,
  frame_cost_without_nitro: 33,
};
