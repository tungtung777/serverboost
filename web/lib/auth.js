import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { getDb } from "@/db";
import { schema } from "@/db";

let _auth = null;

function siteUrl() {
  return (process.env.BETTER_AUTH_URL || "http://localhost:3000").trim().replace(/\/+$/, "");
}

export function getAuth() {
  if (_auth) return _auth;
  const baseURL = siteUrl();
  const trustedOrigins = [
    ...new Set(
      [
        baseURL,
        "https://serverboost-one.vercel.app",
        "https://www.cometnew.com",
        "https://cometnew.com",
        "http://localhost:3000",
      ].filter(Boolean),
    ),
  ];
  _auth = betterAuth({
    database: drizzleAdapter(getDb(), { provider: "pg", schema }),
    emailAndPassword: { enabled: true },
    socialProviders: {
      discord: {
        clientId: process.env.DISCORD_CLIENT_ID || "",
        clientSecret: process.env.DISCORD_CLIENT_SECRET || "",
      },
      google: {
        clientId: process.env.GOOGLE_CLIENT_ID || "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET || "",
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          defaultValue: "customer", // admin | staff | customer
          input: false,
        },
        discordId: {
          type: "string",
          required: false,
          defaultValue: "",
          input: false,
        },
        tier: {
          type: "string",
          required: false,
          defaultValue: "member",
          input: false,
        },
      },
    },
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL,
    trustedOrigins,
  });
  return _auth;
}
