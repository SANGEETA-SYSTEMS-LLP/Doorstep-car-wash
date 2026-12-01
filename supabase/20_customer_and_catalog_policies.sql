-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE POLICY "admins_manage_customer_addresses" ON "public"."customer_addresses" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customer_addresses_delete_own" ON "public"."customer_addresses" AS PERMISSIVE FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_addresses.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "customer_addresses_insert_own" ON "public"."customer_addresses" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_addresses.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "customer_addresses_select_own" ON "public"."customer_addresses" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_addresses.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "customer_addresses_update_own" ON "public"."customer_addresses" AS PERMISSIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_addresses.customer_id) AND (c.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_addresses.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "admins_manage_customers" ON "public"."customers" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customers_select_own" ON "public"."customers" AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "customers_update_own" ON "public"."customers" AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "support_select_customers" ON "public"."customers" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'support'::user_role) AND (p.is_active = true)))));
CREATE POLICY "profiles_read_authorized" ON "public"."profiles" AS PERMISSIVE FOR SELECT TO authenticated USING (((id = ( SELECT auth.uid() AS uid)) OR (( SELECT current_profile_role() AS current_profile_role) = ANY (ARRAY['super_admin'::text, 'sub_admin'::text, 'support'::text, 'supervisor'::text]))));
CREATE POLICY "profiles_update_own" ON "public"."profiles" AS PERMISSIVE FOR UPDATE TO authenticated USING ((id = auth.uid())) WITH CHECK ((id = auth.uid()));
CREATE POLICY "admins_manage_service_checklist_items" ON "public"."service_checklist_items" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "authenticated_read_checklist_items" ON "public"."service_checklist_items" AS PERMISSIVE FOR SELECT TO authenticated USING ((active = true));
CREATE POLICY "admins_manage_service_packages" ON "public"."service_packages" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "authenticated_read_active_packages" ON "public"."service_packages" AS PERMISSIVE FOR SELECT TO authenticated USING ((is_active = true));
CREATE POLICY "admins_manage_service_zones" ON "public"."service_zones" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "authenticated_read_active_zones" ON "public"."service_zones" AS PERMISSIVE FOR SELECT TO authenticated USING ((is_active = true));
CREATE POLICY "admins_manage_services" ON "public"."services" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "authenticated_read_active_services" ON "public"."services" AS PERMISSIVE FOR SELECT TO authenticated USING ((is_active = true));
CREATE POLICY "admins_manage_societies" ON "public"."societies" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "authenticated_read_active_societies" ON "public"."societies" AS PERMISSIVE FOR SELECT TO authenticated USING ((is_active = true));
CREATE POLICY "admins_manage_society_towers" ON "public"."society_towers" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "authenticated_read_active_towers" ON "public"."society_towers" AS PERMISSIVE FOR SELECT TO authenticated USING ((is_active = true));
CREATE POLICY "admins_manage_vehicles" ON "public"."vehicles" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "vehicles_delete_own" ON "public"."vehicles" AS PERMISSIVE FOR DELETE TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = vehicles.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "vehicles_insert_own" ON "public"."vehicles" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = vehicles.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "vehicles_select_own" ON "public"."vehicles" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = vehicles.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "vehicles_update_own" ON "public"."vehicles" AS PERMISSIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = vehicles.customer_id) AND (c.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = vehicles.customer_id) AND (c.user_id = auth.uid())))));
COMMIT;
