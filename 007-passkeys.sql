-- Better Auth passkey plugin table: fingerprint / Face ID / device-PIN sign-in (WebAuthn).
-- Only public keys are stored; the biometric itself never leaves the player's device.
CREATE TABLE IF NOT EXISTS passkey (
  id text PRIMARY KEY,
  name text,
  "publicKey" text NOT NULL,
  "userId" text NOT NULL REFERENCES "user" (id) ON DELETE CASCADE,
  "credentialID" text NOT NULL,
  counter integer NOT NULL,
  "deviceType" text NOT NULL,
  "backedUp" boolean NOT NULL,
  transports text,
  "createdAt" timestamptz DEFAULT now(),
  aaguid text
);

CREATE INDEX IF NOT EXISTS passkey_user_id_idx ON passkey ("userId");
CREATE UNIQUE INDEX IF NOT EXISTS passkey_credential_id_idx ON passkey ("credentialID");
