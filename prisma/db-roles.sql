-- Run ONCE as the owner user (postgres), AFTER the migrations were applied.
-- Replace the password with a long random one.

CREATE ROLE hr_app LOGIN PASSWORD 'ChangeThisStrongPass123';

GRANT CONNECT ON DATABASE hr_system TO hr_app;
GRANT USAGE ON SCHEMA public TO hr_app;

-- Only what the application code really needs:
GRANT SELECT, INSERT, UPDATE         ON "User"       TO hr_app; -- users are deactivated, never deleted
GRANT SELECT, INSERT, UPDATE         ON "Attendance" TO hr_app; -- attendance history is never deleted
GRANT SELECT, INSERT, UPDATE, DELETE ON "OrgUnit"    TO hr_app; -- empty units can be deleted