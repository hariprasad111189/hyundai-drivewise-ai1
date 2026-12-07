import { z } from 'zod';

export const chatRequestSchema = z
  .object({
    conversationId: z.string().uuid('conversationId must be a valid UUID').optional(),
    message: z
      .string()
      .trim()
      .min(1, 'Message cannot be empty')
      .max(2000, 'Message must be 2000 characters or fewer'),
  })
  .strict();

export const renameConversationSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Title is required')
      .max(120, 'Title must be 120 characters or fewer'),
  })
  .strict();

export const conversationPaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(120).optional(),
});

export const uuidParamSchema = z.string().uuid('Invalid conversation ID');

export type ChatRequestBody = z.infer<typeof chatRequestSchema>;
export type RenameConversationBody = z.infer<typeof renameConversationSchema>;
