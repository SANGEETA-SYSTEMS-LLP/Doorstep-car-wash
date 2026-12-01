-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE POLICY "admins_manage_bookings" ON "public"."bookings" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customers_create_own_bookings" ON "public"."bookings" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = bookings.customer_id) AND (c.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM (customer_addresses ca
     JOIN customers c ON ((c.id = ca.customer_id)))
  WHERE ((ca.id = bookings.address_id) AND (c.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM (vehicles v
     JOIN customers c ON ((c.id = v.customer_id)))
  WHERE ((v.id = bookings.vehicle_id) AND (c.user_id = auth.uid()))))));
CREATE POLICY "customers_insert_own_bookings" ON "public"."bookings" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((customer_id = ( SELECT current_customer_id() AS current_customer_id)));
CREATE POLICY "customers_select_own_bookings" ON "public"."bookings" AS PERMISSIVE FOR SELECT TO authenticated USING ((customer_id = ( SELECT current_customer_id() AS current_customer_id)));
CREATE POLICY "supervisors_select_bookings" ON "public"."bookings" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'supervisor'::user_role) AND (p.is_active = true)))));
CREATE POLICY "support_select_bookings" ON "public"."bookings" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'support'::user_role) AND (p.is_active = true)))));
CREATE POLICY "washers_select_assigned_bookings" ON "public"."bookings" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = bookings.assigned_washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "Customers can mark their own notifications read" ON "public"."customer_notifications" AS PERMISSIVE FOR UPDATE TO authenticated USING (((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_notifications.customer_id) AND (c.user_id = ( SELECT auth.uid() AS uid))))) AND (read_at IS NULL))) WITH CHECK (((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_notifications.customer_id) AND (c.user_id = ( SELECT auth.uid() AS uid))))) AND (read_at IS NOT NULL)));
CREATE POLICY "Customers can read their own notifications" ON "public"."customer_notifications" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = customer_notifications.customer_id) AND (c.user_id = ( SELECT auth.uid() AS uid))))));
CREATE POLICY "admins_manage_extra_charge_requests" ON "public"."extra_charge_requests" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "supervisors_select_extra_charges" ON "public"."extra_charge_requests" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'supervisor'::user_role) AND (p.is_active = true)))));
CREATE POLICY "supervisors_update_extra_charges" ON "public"."extra_charge_requests" AS PERMISSIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'supervisor'::user_role) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'supervisor'::user_role) AND (p.is_active = true)))));
CREATE POLICY "admins_manage_notifications" ON "public"."notifications" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "users_select_own_notifications" ON "public"."notifications" AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "users_update_own_notifications" ON "public"."notifications" AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
CREATE POLICY "admins_manage_reviews" ON "public"."reviews" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customers_create_own_reviews" ON "public"."reviews" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = reviews.customer_id) AND (c.user_id = auth.uid())))) AND (EXISTS ( SELECT 1
   FROM (bookings b
     JOIN customers c ON ((c.id = b.customer_id)))
  WHERE ((b.id = reviews.booking_id) AND (b.assigned_washer_id = reviews.washer_id) AND (c.user_id = auth.uid()) AND (b.status = ANY (ARRAY['service_completed'::booking_status, 'customer_confirmed'::booking_status, 'payment_completed'::booking_status, 'closed'::booking_status])))))));
CREATE POLICY "customers_select_own_reviews" ON "public"."reviews" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = reviews.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "washers_select_own_reviews" ON "public"."reviews" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = reviews.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "Support staff can update support tickets" ON "public"."support_tickets" AS PERMISSIVE FOR UPDATE TO authenticated USING ((( SELECT current_profile_role() AS current_profile_role) = ANY (ARRAY['support'::text, 'supervisor'::text, 'sub_admin'::text, 'super_admin'::text]))) WITH CHECK ((( SELECT current_profile_role() AS current_profile_role) = ANY (ARRAY['support'::text, 'supervisor'::text, 'sub_admin'::text, 'super_admin'::text])));
CREATE POLICY "Users can create their own support tickets" ON "public"."support_tickets" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((created_by = ( SELECT auth.uid() AS uid)));
CREATE POLICY "Users can read their own support tickets" ON "public"."support_tickets" AS PERMISSIVE FOR SELECT TO authenticated USING (((created_by = ( SELECT auth.uid() AS uid)) OR (( SELECT current_profile_role() AS current_profile_role) = ANY (ARRAY['support'::text, 'supervisor'::text, 'sub_admin'::text, 'super_admin'::text]))));
COMMIT;
