import { createClient } from '@supabase/supabase-js';
import { config as loadDotenv } from 'dotenv';
import { resolve } from 'node:path';

loadDotenv({ path: resolve(process.cwd(), '.env') });

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const USER_A_EMAIL = process.env.SEC_USER_A_EMAIL;
const USER_A_PASSWORD = process.env.SEC_USER_A_PASSWORD;
const USER_B_EMAIL = process.env.SEC_USER_B_EMAIL;
const USER_B_PASSWORD = process.env.SEC_USER_B_PASSWORD;
const API_BASE_URL = (process.env.API_BASE_URL ?? 'http://localhost:4000').replace(/\/+$/, '');

function hasAllRequiredEnv(): boolean {
  return Boolean(
    SUPABASE_URL &&
      SUPABASE_ANON_KEY &&
      SUPABASE_SERVICE_ROLE_KEY &&
      USER_A_EMAIL &&
      USER_A_PASSWORD &&
      USER_B_EMAIL &&
      USER_B_PASSWORD,
  );
}

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`Security check failed: ${message}`);
  }
}

async function main() {
  if (!hasAllRequiredEnv()) {
    console.log(
      [
        'SKIP security:live — required live verification credentials are not set.',
        'To run live RLS/storage/API isolation checks, set:',
        '  SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY,',
        '  SEC_USER_A_EMAIL, SEC_USER_A_PASSWORD,',
        '  SEC_USER_B_EMAIL, SEC_USER_B_PASSWORD,',
        '  and optionally API_BASE_URL (defaults to http://localhost:4000)',
      ].join('\n'),
    );
    process.exit(0);
  }

  const anonClient = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const adminClient = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 1. Anon access blocked by RLS & RPC REVOKE
  for (const table of ['documents', 'conversations', 'saved_vehicles', 'audit_logs']) {
    const { data, error } = await anonClient.from(table).select('id').limit(5);
    assert(
      error !== null || (Array.isArray(data) && data.length === 0),
      `anon client must not read ${table} rows`,
    );
  }

  const dummyVec = `[${Array(768).fill(0).join(',')}]`;
  const rpcAnon = await anonClient.rpc('match_chunks', {
    query_embedding: dummyVec,
    match_count: 1,
    similarity_threshold: 0.5,
    filter_owner: '00000000-0000-4000-8000-000000000001',
  });
  assert(rpcAnon.error !== null, 'anon client must NOT be able to execute match_chunks RPC');

  // 2. Sign in User A and User B via Supabase Auth
  const loginA = await createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  }).auth.signInWithPassword({ email: USER_A_EMAIL!, password: USER_A_PASSWORD! });
  assert(!loginA.error && loginA.data.session, `Unable to sign in SEC_USER_A: ${loginA.error?.message}`);

  const loginB = await createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
  }).auth.signInWithPassword({ email: USER_B_EMAIL!, password: USER_B_PASSWORD! });
  assert(!loginB.error && loginB.data.session, `Unable to sign in SEC_USER_B: ${loginB.error?.message}`);

  const userA = loginA.data.user!;
  const tokenA = loginA.data.session!.access_token;
  const userB = loginB.data.user!;
  const tokenB = loginB.data.session!.access_token;

  const clientA = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${tokenA}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const clientB = createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
    global: { headers: { Authorization: `Bearer ${tokenB}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // 3. Cross-user DB RLS isolation using temporary conversation owned by User A
  const { data: convA, error: convErr } = await adminClient
    .from('conversations')
    .insert({ user_id: userA.id, title: '__security_live_probe__' })
    .select('id')
    .single();
  assert(!convErr && convA?.id, `Failed to insert probe conversation: ${convErr?.message}`);

  try {
    const { data: bReadA } = await clientB
      .from('conversations')
      .select('id')
      .eq('id', convA.id);
    assert((bReadA ?? []).length === 0, 'User B RLS must block reading User A conversation');

    const { data: aReadA } = await clientA
      .from('conversations')
      .select('id')
      .eq('id', convA.id);
    assert((aReadA ?? []).length === 1, 'User A RLS should allow reading own conversation');

    // 4. Cross-user storage bucket isolation: User A cannot upload to User B folder
    const uploadViolation = await clientA.storage
      .from('brochures')
      .upload(`${userB.id}/security-probe.pdf`, Buffer.from('%PDF-1.4\n'), {
        contentType: 'application/pdf',
        upsert: false,
      });
    assert(uploadViolation.error !== null, 'User A must NOT upload into User B storage prefix');

    // 5. Deployed / local HTTP API checks when API_BASE_URL is reachable
    try {
      const apiConvRes = await fetch(`${API_BASE_URL}/api/conversations/${convA.id}`, {
        headers: { Authorization: `Bearer ${tokenB}` },
      });
      assert(apiConvRes.status === 404, `Expected 404 for cross-user conversation API read, got ${apiConvRes.status}`);

      const adminRes = await fetch(`${API_BASE_URL}/api/admin/overview`, {
        headers: { Authorization: `Bearer ${tokenA}` },
      });
      assert(
        adminRes.status === 403 || adminRes.status === 200,
        `Unexpected status from /api/admin/overview: ${adminRes.status}`,
      );
      if (adminRes.status === 200) {
        console.log('NOTE: SEC_USER_A has admin role; use a non-admin SEC_USER_A to verify 403.');
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith('Security check failed')) {
        throw err;
      }
      console.log(`INFO: Skipping HTTP API probes (${API_BASE_URL} not reachable).`);
    }
  } finally {
    await adminClient.from('conversations').delete().eq('id', convA.id);
  }

  console.log('PASS security:live — RLS, storage isolation, and RPC privileges verified.');
}

void main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
