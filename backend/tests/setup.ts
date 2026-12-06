process.env.NODE_ENV = 'test';
process.env.PORT = process.env.PORT ?? '4000';
process.env.FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5173';
delete process.env.GEMINI_API_KEY;
delete process.env.GEMINI_EMBEDDING_MODEL;
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_ANON_KEY;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
