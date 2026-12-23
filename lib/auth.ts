import { BetterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "./db";

export const auth = BetterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
});
