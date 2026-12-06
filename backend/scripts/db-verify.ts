/**
 * Verifies that Supabase schema, seed data, and storage are in place.
 * Usage: npm run db:verify -w backend
 */
import { createClient } from '@supabase/supabase-js';
import { config as loadDotenv } from 'dotenv';

loadDotenv();

type CheckResult = {
  name: string;
  pass: boolean;
  detail: string;
};

const REQUIRED_TABLES = [
  'profiles',
  'vehicles',
  'vehicle_variants',
  'documents',
  'document_processing_jobs',
  'document_pages',
  'document_chunks',
  'conversations',
  'messages',
  'message_sources',
  'saved_vehicles',
  'saved_comparisons',
  'recommendations',
  'customer_preferences',
  'audit_logs',
] as const;

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var: ${name}`);
  }
  return value;
}

function printTable(results: CheckResult[]): void {
  const nameWidth = Math.max(...results.map((r) => r.name.length), 4);
  const statusWidth = 6;
  console.log('');
  console.log(`${'Check'.padEnd(nameWidth)}  ${'Status'.padEnd(statusWidth)}  Detail`);
  console.log(`${'-'.repeat(nameWidth)}  ${'-'.repeat(statusWidth)}  ${'-'.repeat(40)}`);
  for (const result of results) {
    const status = result.pass ? 'PASS' : 'FAIL';
    console.log(
      `${result.name.padEnd(nameWidth)}  ${status.padEnd(statusWidth)}  ${result.detail}`,
    );
  }
  console.log('');
}

async function main(): Promise<void> {
  const url = requireEnv('SUPABASE_URL');
  const serviceRoleKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');

  const admin = createClient(url, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const results: CheckResult[] = [];

  for (const table of REQUIRED_TABLES) {
    const { error } = await admin.from(table).select('*', { count: 'exact', head: true });
    results.push({
      name: `table:${table}`,
      pass: !error,
      detail: error ? error.message : 'exists',
    });
  }

  const { data: vectorEnabled, error: vectorError } = await admin.rpc('extension_enabled', {
    ext_name: 'vector',
  });
  results.push({
    name: 'extension:vector',
    pass: !vectorError && vectorEnabled === true,
    detail: vectorError
      ? vectorError.message
      : vectorEnabled === true
        ? 'enabled'
        : `unexpected result: ${String(vectorEnabled)}`,
  });

  const zeroEmbedding = Array.from({ length: 768 }, () => 0);
  const { error: matchError } = await admin.rpc('match_chunks', {
    query_embedding: zeroEmbedding,
    match_count: 1,
    similarity_threshold: 2,
    filter_owner: '00000000-0000-0000-0000-000000000000',
    filter_model: null,
    filter_document_ids: null,
  });

  const matchMissing =
    Boolean(matchError) && /could not find|PGRST202|404|does not exist/i.test(matchError.message);

  results.push({
    name: 'function:match_chunks',
    pass: !matchMissing,
    detail: matchMissing
      ? matchError!.message
      : matchError
        ? `callable (${matchError.message})`
        : 'callable',
  });

  const { count: vehicleCount, error: vehicleError } = await admin
    .from('vehicles')
    .select('id', { count: 'exact', head: true });

  results.push({
    name: 'seed:vehicles',
    pass: !vehicleError && (vehicleCount ?? 0) === 4,
    detail: vehicleError
      ? vehicleError.message
      : `count=${vehicleCount ?? 0} (expected 4)`,
  });

  const { data: buckets, error: bucketError } = await admin.storage.listBuckets();
  const brochures = buckets?.find((b) => b.id === 'brochures' || b.name === 'brochures');
  results.push({
    name: 'storage:brochures',
    pass: !bucketError && Boolean(brochures) && brochures?.public === false,
    detail: bucketError
      ? bucketError.message
      : !brochures
        ? 'bucket missing'
        : brochures.public
          ? 'exists but public=true (expected private)'
          : 'exists and private',
  });

  printTable(results);

  const failed = results.filter((r) => !r.pass);
  if (failed.length > 0) {
    console.error(`db:verify FAILED (${failed.length} check(s))`);
    process.exit(1);
  }

  console.log('db:verify PASSED');
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`db:verify crashed: ${message}`);
  process.exit(1);
});
