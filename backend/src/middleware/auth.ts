import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import type { AuthUser, UserRole } from '../types/auth.js';
import { sendError } from '../utils/response.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
};

function extractBearerToken(header: string | undefined): string | null {
  if (!header) {
    return null;
  }
  const [scheme, token] = header.split(' ');
  if (!scheme || !token || scheme.toLowerCase() !== 'bearer' || token.trim().length === 0) {
    return null;
  }
  return token.trim();
}

async function loadProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await getSupabaseAdmin()
    .from('profiles')
    .select('id, email, full_name, role')
    .eq('id', userId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  return data as ProfileRow;
}

/** Validates Bearer JWT via Supabase Auth and attaches the database profile to req.user. */
export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req.header('authorization'));
  if (!token) {
    sendError(res, 401, 'UNAUTHORIZED', 'Missing or invalid Authorization bearer token');
    return;
  }

  try {
    const admin = getSupabaseAdmin();
    const { data, error } = await admin.auth.getUser(token);

    if (error || !data.user) {
      sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired access token');
      return;
    }

    const profile = await loadProfile(data.user.id);
    if (!profile) {
      sendError(res, 401, 'UNAUTHORIZED', 'User profile not found');
      return;
    }

    req.user = {
      id: profile.id,
      email: profile.email,
      fullName: profile.full_name,
      role: profile.role,
    };

    next();
  } catch {
    sendError(res, 401, 'UNAUTHORIZED', 'Invalid or expired access token');
  }
}

/** Requires an authenticated user whose database profile role is admin. */
export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    sendError(res, 401, 'UNAUTHORIZED', 'Authentication required');
    return;
  }

  if (req.user.role !== 'admin') {
    sendError(res, 403, 'FORBIDDEN', 'Admin access required');
    return;
  }

  next();
}
