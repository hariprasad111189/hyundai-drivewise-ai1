const API_BASE_URL = (process.env.API_BASE_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
const FRONTEND_ORIGIN = process.env.FRONTEND_ORIGIN?.trim().replace(/\/+$/, '');

function assert(condition: unknown, message: string): void {
  if (!condition) {
    throw new Error(`Smoke check failed: ${message}`);
  }
}

async function main() {
  console.log(`Running production smoke checks against ${API_BASE_URL}`);

  // 1. GET /api/health
  const healthRes = await fetch(`${API_BASE_URL}/api/health`);
  assert(healthRes.status === 200, `GET /api/health expected 200, got ${healthRes.status}`);
  const healthBody = (await healthRes.json()) as {
    success?: boolean;
    data?: { status?: string };
  };
  assert(
    healthBody.success === true && healthBody.data?.status === 'ok',
    'GET /api/health body invalid',
  );

  // Security headers
  assert(!healthRes.headers.get('x-powered-by'), 'x-powered-by header must not be present');
  assert(
    healthRes.headers.get('x-content-type-options') === 'nosniff',
    'x-content-type-options: nosniff header missing',
  );
  assert(
    Boolean(healthRes.headers.get('content-security-policy')),
    'content-security-policy header missing',
  );

  // 2. GET /api/ready
  const readyRes = await fetch(`${API_BASE_URL}/api/ready`);
  assert(readyRes.status === 200, `GET /api/ready expected 200, got ${readyRes.status}`);
  const readyBody = (await readyRes.json()) as {
    success?: boolean;
    data?: { status?: string; checks?: Record<string, string> };
  };
  assert(readyBody.success === true && Boolean(readyBody.data?.checks), 'GET /api/ready body invalid');

  // 3. Unauthenticated /api/auth/me -> 401
  const unauthRes = await fetch(`${API_BASE_URL}/api/auth/me`);
  assert(unauthRes.status === 401, `GET /api/auth/me expected 401, got ${unauthRes.status}`);
  const unauthText = await unauthRes.text();
  assert(!unauthText.includes('node_modules') && !unauthText.includes('"stack"'), 'Error leaks internals');

  // 4. Unknown route -> 404 without stack trace
  const notFoundRes = await fetch(`${API_BASE_URL}/api/does-not-exist-smoke`);
  assert(notFoundRes.status === 404, `Unknown route expected 404, got ${notFoundRes.status}`);
  const notFoundText = await notFoundRes.text();
  assert(!notFoundText.includes('node_modules') && !notFoundText.includes('"stack"'), '404 leaks internals');

  // 5. CORS preflight rejection for untrusted origin
  const evilPreflight = await fetch(`${API_BASE_URL}/api/health`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://evil.example',
      'Access-Control-Request-Method': 'GET',
    },
  });
  assert(
    evilPreflight.status === 403 && !evilPreflight.headers.get('access-control-allow-origin'),
    `Evil CORS preflight was not rejected properly (status=${evilPreflight.status})`,
  );

  // 6. CORS preflight allow for configured FRONTEND_ORIGIN (if provided)
  if (FRONTEND_ORIGIN) {
    const allowedPreflight = await fetch(`${API_BASE_URL}/api/health`, {
      method: 'OPTIONS',
      headers: {
        Origin: FRONTEND_ORIGIN,
        'Access-Control-Request-Method': 'GET',
      },
    });
    assert(
      allowedPreflight.status === 204 &&
        allowedPreflight.headers.get('access-control-allow-origin') === FRONTEND_ORIGIN,
      `Allowed CORS preflight for ${FRONTEND_ORIGIN} failed (status=${allowedPreflight.status})`,
    );
  }

  console.log('PASS smoke:prod — health, ready, auth 401, CORS, security headers, and error redaction verified.');
}

void main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
