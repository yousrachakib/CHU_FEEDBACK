DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role = 'reader');
UPDATE users SET role = 'writer', active = false, updated_at = now() WHERE role = 'reader';
ALTER TABLE users DROP CONSTRAINT users_role_check;
ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('writer', 'validator', 'admin'));
