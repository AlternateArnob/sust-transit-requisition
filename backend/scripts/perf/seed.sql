-- Synthetic load for the performance pass (Part 2 Step 24, item 3). NEVER run this on a real database.
--
--   mysql -uroot -e "DROP DATABASE IF EXISTS sust_transit_perf; CREATE DATABASE sust_transit_perf CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci"
--   DB_NAME=sust_transit_perf npm run migrate
--   mysql -uroot sust_transit_perf < scripts/perf/seed.sql
--   DB_NAME=sust_transit_perf npm run perf:profile
--
-- Adds 4,000 requisitions (with trips and, where approved, allocations), 12,000 notifications and
-- 20,000 audit rows, 20 vehicles with drivers, 6 department heads, 60 applicants and the three
-- Transport Office accounts. Edit the numbers (`n<=4000` ...) to try a larger load.

SET SESSION cte_max_recursion_depth = 30000;
SET @now = '2026-11-30 06:00:00';

-- staff, heads, applicants
INSERT INTO users (id,email,role,applicant_profile,full_name,department,head_of_department,is_verified,is_active)
SELECT UUID(), CONCAT('head',n,'@sust.edu'), 'DepartmentHead','Teacher', CONCAT('Head ',n), CONCAT('Dept ',n), CONCAT('Dept ',n),1,1
FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM s WHERE n<6) SELECT n FROM s) x;
INSERT INTO users (id,email,role,full_name,is_verified,is_active) VALUES
 (UUID(),'tic@sust.edu','TransportInCharge','TIC',1,1),(UUID(),'ta@sust.edu','TransportAdministrator','TA',1,1),(UUID(),'sa@sust.edu','SuperAdmin','SA',1,1);
INSERT INTO users (id,email,role,applicant_profile,full_name,department,is_verified,is_active)
SELECT UUID(), CONCAT('app',n,'@sust.edu'),'Applicant','Teacher',CONCAT('Applicant ',n),CONCAT('Dept ',(n MOD 6)+1),1,1
FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM s WHERE n<60) SELECT n FROM s) x;

-- fleet
INSERT INTO drivers (id,name,designation,status)
SELECT UUID(), CONCAT('Driver ',n),'Driver','Active' FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM s WHERE n<20) SELECT n FROM s) x;
INSERT INTO vehicles (id,registration_number,category,operational_status,available_for_requisition,permanent_driver_id)
SELECT UUID(), CONCAT('DHAKA-',n), ELT(1+(n MOD 4),'Car','Jeep','Microbus','Minibus'),'Active',1,
       (SELECT id FROM (SELECT id, ROW_NUMBER() OVER (ORDER BY name) rn FROM drivers) d WHERE d.rn=n)
FROM (WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM s WHERE n<20) SELECT n FROM s) x;

-- numbered helper tables
CREATE TEMPORARY TABLE apps AS SELECT id, full_name, department, ROW_NUMBER() OVER (ORDER BY email) rn FROM users WHERE role='Applicant';
CREATE TEMPORARY TABLE vs AS SELECT id, ROW_NUMBER() OVER (ORDER BY registration_number) rn, permanent_driver_id FROM vehicles;
CREATE TEMPORARY TABLE nums AS WITH RECURSIVE s(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM s WHERE n<20000) SELECT n FROM s;

INSERT INTO requisitions (id,requester_id,requester_name,applicant_profile,department,contact_number,requisition_type,purpose,start_date,end_date,status,created_at,updated_at)
SELECT CONCAT('TRS-2026-',LPAD(n.n,5,'0')), a.id, a.full_name,'Teacher',a.department,'01700000000',
       ELT(1+(n.n MOD 3),'Personal','Departmental/Official','Club'), CONCAT('Seed trip purpose number ',n.n),
       DATE_ADD(DATE(@now), INTERVAL (n.n MOD 120)-60 DAY), DATE_ADD(DATE(@now), INTERVAL (n.n MOD 120)-60 DAY),
       ELT(1+(n.n MOD 10),'Draft','Pending Recommendation','Pending on Transport Office','Pending Administrator','Approved','Approved','Approved','Completed','Ready for Accounts','Rejected'),
       DATE_SUB(@now, INTERVAL (4000-n.n)*140 MINUTE), DATE_SUB(@now, INTERVAL (4000-n.n)*140 MINUTE)
FROM nums n JOIN apps a ON a.rn = (n.n MOD 60)+1 WHERE n.n<=4000;

INSERT INTO trips (id,requisition_id,position,trip_date,start_time,end_time,vehicle_category,route,stoppage_sequence,passenger_groups,status)
SELECT UUID(), r.id, 1, r.start_date, MAKETIME(8+(CAST(SUBSTRING(r.id,10) AS UNSIGNED) MOD 8),0,0), MAKETIME(10+(CAST(SUBSTRING(r.id,10) AS UNSIGNED) MOD 8),0,0),
       'Any','Campus to City','[]','[]',
       CASE r.status WHEN 'Approved' THEN 'Approved' WHEN 'Completed' THEN 'Completed' WHEN 'Ready for Accounts' THEN 'Completed' WHEN 'Rejected' THEN 'Rejected' ELSE 'Pending' END
FROM requisitions r;

INSERT INTO allocations (id,requisition_id,trip_id,vehicle_id,driver_id,alloc_date,start_time,end_time,allocated_by,allocated_at)
SELECT UUID(), t.requisition_id, t.id, v.id, v.permanent_driver_id, t.trip_date, t.start_time, t.end_time,
       (SELECT id FROM users WHERE role='TransportInCharge'), @now
FROM trips t JOIN requisitions r ON r.id=t.requisition_id
JOIN vs v ON v.rn = (CAST(SUBSTRING(r.id,10) AS UNSIGNED) MOD 20)+1
WHERE r.status IN ('Pending Administrator','Approved','Completed','Ready for Accounts');

INSERT INTO notifications (id,recipient_user_id,type,message,link_type,link_id,is_read,created_at)
SELECT UUID(), a.id, 'requisition.updated', 'Seed notification', 'requisition', CONCAT('TRS-2026-',LPAD((n.n MOD 4000)+1,5,'0')), n.n MOD 3 = 0,
       DATE_SUB(@now, INTERVAL n.n*30 MINUTE)
FROM nums n JOIN apps a ON a.rn=(n.n MOD 60)+1 WHERE n.n<=12000;

INSERT INTO audit_logs (actor_user_id,actor_role,action,entity_type,entity_id,created_at)
SELECT NULL,'Applicant', ELT(1+(n.n MOD 4),'requisition.created','requisition.submitted','allocation.assigned','trip.approved'),
       'requisition', CONCAT('TRS-2026-',LPAD((n.n MOD 4000)+1,5,'0')), DATE_SUB(@now, INTERVAL n.n*20 MINUTE)
FROM nums n WHERE n.n<=20000;

-- every submitted requisition was recommended by the head of its department, so "Recommended by me"
-- has a realistic number of rows (about 600 for each of the six heads' departments)
UPDATE requisitions r JOIN users h ON h.role = 'DepartmentHead' AND h.head_of_department = r.department
SET r.recommender_id = h.id, r.recommender_name = h.full_name, r.recommended_at = DATE_ADD(r.created_at, INTERVAL 1 DAY)
WHERE r.status NOT IN ('Draft', 'Pending Recommendation');
ANALYZE TABLE requisitions, trips, allocations, notifications, audit_logs;
