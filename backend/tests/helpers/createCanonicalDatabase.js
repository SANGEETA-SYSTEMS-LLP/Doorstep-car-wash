import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { supabaseInstallFiles } from "./supabaseInstallFiles.js";

export async function createCanonicalDatabase() {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE ROLE service_role BYPASSRLS;
      CREATE SCHEMA storage;
      CREATE TABLE storage.buckets (
        id text PRIMARY KEY, name text, public boolean, file_size_limit bigint,
        allowed_mime_types text[]
      );
      CREATE SCHEMA auth;
      CREATE TABLE auth.users (
        id uuid PRIMARY KEY, email text,
        raw_user_meta_data jsonb DEFAULT '{}', raw_app_meta_data jsonb DEFAULT '{}'
      );
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      CREATE PUBLICATION supabase_realtime;
    `);
    for (const file of supabaseInstallFiles) {
      let sql = await readFile(new URL(`../../../supabase/${file}`, import.meta.url), "utf8");
      // PGlite provides gen_random_uuid but not Supabase's pgcrypto extension.
      sql = sql.replace(/CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pgcrypto\s*;/i, "");
      await db.exec(sql);
    }
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}
