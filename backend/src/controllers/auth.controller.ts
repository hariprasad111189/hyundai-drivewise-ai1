import type { NextFunction, Request, Response } from 'express';
import { getSupabaseAdmin } from '../config/supabase.js';
import { AppError } from '../middleware/error-handler.js';
import { writeAuditLog } from '../services/audit.js';
import type { ProfileDto } from '../types/auth.js';
import { sendSuccess } from '../utils/response.js';
import { deleteAccountSchema, updateProfileSchema } from '../validators/auth.validators.js';

function toProfileDto(user: NonNullable<Request['user']>): ProfileDto {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    role: user.role,
  };
}

export async function getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    sendSuccess(res, toProfileDto(req.user));
  } catch (error) {
    next(error);
  }
}

export async function patchMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Invalid profile update payload';
      throw new AppError(400, 'VALIDATION_ERROR', message);
    }

    const { data, error } = await getSupabaseAdmin()
      .from('profiles')
      .update({ full_name: parsed.data.full_name })
      .eq('id', req.user.id)
      .select('id, email, full_name, role')
      .single();

    if (error || !data) {
      throw new AppError(500, 'PROFILE_UPDATE_FAILED', 'Unable to update profile');
    }

    await writeAuditLog({
      userId: req.user.id,
      action: 'profile.update',
      entityType: 'profile',
      entityId: req.user.id,
      metadata: { full_name: parsed.data.full_name },
    });

    req.user = {
      id: data.id,
      email: data.email,
      fullName: data.full_name,
      role: data.role,
    };

    sendSuccess(res, {
      id: data.id,
      email: data.email,
      full_name: data.full_name,
      role: data.role,
    } satisfies ProfileDto);
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    await writeAuditLog({
      userId: req.user.id,
      action: 'auth.logout',
      entityType: 'session',
      entityId: req.user.id,
      metadata: { email: req.user.email },
    });

    sendSuccess(res, { loggedOut: true });
  } catch (error) {
    next(error);
  }
}

export async function deleteMe(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }

    const parsed = deleteAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      const message = parsed.error.issues[0]?.message ?? 'Type DELETE to confirm account deletion';
      throw new AppError(400, 'VALIDATION_ERROR', message);
    }

    const userId = req.user.id;
    const admin = getSupabaseAdmin();
    const bucket = admin.storage.from('brochures');

    // Collect storage object paths under <userId>/ in batches plus any document records.
    const pathsToRemove = new Set<string>();
    const pageLimit = 100;
    let offset = 0;

    for (;;) {
      const { data: objects, error: listError } = await bucket.list(userId, {
        limit: pageLimit,
        offset,
      });
      if (listError) {
        throw new AppError(500, 'ACCOUNT_DELETE_FAILED', 'Unable to list user storage files');
      }
      if (!objects || objects.length === 0) {
        break;
      }
      for (const obj of objects) {
        if (obj.name) {
          pathsToRemove.add(`${userId}/${obj.name}`);
        }
      }
      if (objects.length < pageLimit) {
        break;
      }
      offset += pageLimit;
    }

    const { data: userDocs, error: docsError } = await admin
      .from('documents')
      .select('storage_path')
      .eq('owner_id', userId);

    if (docsError) {
      throw new AppError(500, 'ACCOUNT_DELETE_FAILED', 'Unable to inspect user documents');
    }

    for (const row of userDocs ?? []) {
      const storagePath = (row as { storage_path?: string }).storage_path;
      if (storagePath) {
        pathsToRemove.add(storagePath);
      }
    }

    const removeList = Array.from(pathsToRemove);
    for (let i = 0; i < removeList.length; i += 100) {
      const batch = removeList.slice(i, i + 100);
      const { error: removeError } = await bucket.remove(batch);
      if (removeError) {
        throw new AppError(500, 'ACCOUNT_DELETE_FAILED', 'Unable to delete stored documents');
      }
    }

    const { error: deleteUserError } = await admin.auth.admin.deleteUser(userId);
    if (deleteUserError) {
      throw new AppError(500, 'ACCOUNT_DELETE_FAILED', 'Unable to delete user account');
    }

    await writeAuditLog({
      userId: null,
      action: 'account.delete',
      entityType: 'account',
      entityId: userId,
      metadata: {
        userId,
        storage_objects_removed: removeList.length,
      },
    });

    sendSuccess(res, { deleted: true });
  } catch (error) {
    next(error);
  }
}

export function protectedPing(req: Request, res: Response): void {
  sendSuccess(res, {
    ok: true,
    userId: req.user?.id ?? null,
  });
}

export function adminPing(req: Request, res: Response): void {
  sendSuccess(res, {
    ok: true,
    admin: true,
    userId: req.user?.id ?? null,
  });
}
