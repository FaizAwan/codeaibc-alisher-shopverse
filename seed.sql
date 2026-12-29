-- seed.sql runs automatically on publish.
-- The super admin account is created by the server on first start
-- (server/db.js ensureSuperAdmin) using bcrypt, with the password taken from
-- the SUPERADMIN_PASSWORD environment variable, so no hash is stored here.
SELECT 1;