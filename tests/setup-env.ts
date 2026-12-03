// Minimal environment so server modules can be imported without a running database.
// Nothing in these tests queries the database.
process.env.DATABASE_URL ??= "postgresql://test:test@127.0.0.1:1/test";
process.env.AUTH_SECRET ??= "test-secret-test-secret-test-secret-0123456789";
process.env.CRAWLER_USER_AGENT ??= "TrivoraLeadBot/1.0 (test)";
