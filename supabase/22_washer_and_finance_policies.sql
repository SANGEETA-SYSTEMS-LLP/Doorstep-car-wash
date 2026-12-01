-- WashNow canonical schema section. Run in the order listed in README.md.
BEGIN;
CREATE POLICY "admins_manage_booking_assignments" ON "public"."booking_assignments" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "washers_select_own_assignments" ON "public"."booking_assignments" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = booking_assignments.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "admins_manage_booking_service_checklist" ON "public"."booking_service_checklist" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customers_select_booking_checklist" ON "public"."booking_service_checklist" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM (bookings b
     JOIN customers c ON ((c.id = b.customer_id)))
  WHERE ((b.id = booking_service_checklist.booking_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "washers_select_booking_checklist" ON "public"."booking_service_checklist" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM (bookings b
     JOIN washers w ON ((w.id = b.assigned_washer_id)))
  WHERE ((b.id = booking_service_checklist.booking_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "washers_update_booking_checklist" ON "public"."booking_service_checklist" AS PERMISSIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM (bookings b
     JOIN washers w ON ((w.id = b.assigned_washer_id)))
  WHERE ((b.id = booking_service_checklist.booking_id) AND (w.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM (bookings b
     JOIN washers w ON ((w.id = b.assigned_washer_id)))
  WHERE ((b.id = booking_service_checklist.booking_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "admins_manage_booking_service_photos" ON "public"."booking_service_photos" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customers_select_booking_photos" ON "public"."booking_service_photos" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM (bookings b
     JOIN customers c ON ((c.id = b.customer_id)))
  WHERE ((b.id = booking_service_photos.booking_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "admins_manage_booking_status_history" ON "public"."booking_status_history" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customers_select_booking_history" ON "public"."booking_status_history" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM (bookings b
     JOIN customers c ON ((c.id = b.customer_id)))
  WHERE ((b.id = booking_status_history.booking_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "support_select_booking_history" ON "public"."booking_status_history" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'support'::user_role) AND (p.is_active = true)))));
CREATE POLICY "washers_select_booking_history" ON "public"."booking_status_history" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM (bookings b
     JOIN washers w ON ((w.id = b.assigned_washer_id)))
  WHERE ((b.id = booking_status_history.booking_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "accountants_select_payments" ON "public"."payments" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['accountant'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "admins_manage_payments" ON "public"."payments" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "customers_select_own_payments" ON "public"."payments" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM customers c
  WHERE ((c.id = payments.customer_id) AND (c.user_id = auth.uid())))));
CREATE POLICY "admins_manage_washer_availability" ON "public"."washer_availability" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "washers_manage_own_availability" ON "public"."washer_availability" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_availability.washer_id) AND (w.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_availability.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "accountants_select_earnings" ON "public"."washer_earnings" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['accountant'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "admins_manage_washer_earnings" ON "public"."washer_earnings" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "washers_select_own_earnings" ON "public"."washer_earnings" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_earnings.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "admins_manage_washer_locations" ON "public"."washer_locations" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "washers_insert_own_location" ON "public"."washer_locations" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_locations.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "washers_select_own_location" ON "public"."washer_locations" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_locations.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "washers_update_own_location" ON "public"."washer_locations" AS PERMISSIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_locations.washer_id) AND (w.user_id = auth.uid()))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_locations.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "accountants_create_settlements" ON "public"."washer_settlements" AS PERMISSIVE FOR INSERT TO authenticated WITH CHECK (((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['accountant'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))) AND (processed_by = auth.uid())));
CREATE POLICY "accountants_select_settlements" ON "public"."washer_settlements" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['accountant'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "accountants_update_settlements" ON "public"."washer_settlements" AS PERMISSIVE FOR UPDATE TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['accountant'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['accountant'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "admins_manage_washer_settlements" ON "public"."washer_settlements" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "washers_select_own_settlements" ON "public"."washer_settlements" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_settlements.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "admins_manage_washer_skills" ON "public"."washer_skills" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "washers_select_own_skills" ON "public"."washer_skills" AS PERMISSIVE FOR SELECT TO authenticated USING ((EXISTS ( SELECT 1
   FROM washers w
  WHERE ((w.id = washer_skills.washer_id) AND (w.user_id = auth.uid())))));
CREATE POLICY "admins_manage_washers" ON "public"."washers" AS PERMISSIVE FOR ALL TO authenticated USING ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true))))) WITH CHECK ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = ANY (ARRAY['super_admin'::user_role, 'sub_admin'::user_role])) AND (p.is_active = true)))));
CREATE POLICY "supervisors_select_washers" ON "public"."washers" AS PERMISSIVE FOR SELECT TO authenticated USING ((supervisor_id = auth.uid()));
CREATE POLICY "washers_select_own" ON "public"."washers" AS PERMISSIVE FOR SELECT TO authenticated USING ((user_id = auth.uid()));
CREATE POLICY "washers_update_own" ON "public"."washers" AS PERMISSIVE FOR UPDATE TO authenticated USING ((user_id = auth.uid())) WITH CHECK ((user_id = auth.uid()));
COMMIT;
