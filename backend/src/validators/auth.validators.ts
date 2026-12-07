import { z } from 'zod';

export const updateProfileSchema = z
  .object({
    full_name: z
      .string({ required_error: 'full_name is required' })
      .trim()
      .min(1, 'full_name is required')
      .max(120, 'full_name must be at most 120 characters'),
  })
  .strict();

export const deleteAccountSchema = z
  .object({
    confirm: z.literal('DELETE', {
      errorMap: () => ({ message: 'Type DELETE to confirm account deletion' }),
    }),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
export type DeleteAccountInput = z.infer<typeof deleteAccountSchema>;
