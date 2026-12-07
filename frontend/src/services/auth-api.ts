import type { Profile } from '@/types/auth';
import { apiFetch } from './api';

export function fetchProfile(): Promise<Profile> {
  return apiFetch<Profile>('/api/auth/me');
}

export function updateProfileName(fullName: string): Promise<Profile> {
  return apiFetch<Profile>('/api/auth/me', {
    method: 'PATCH',
    body: JSON.stringify({ full_name: fullName }),
  });
}

export function logoutOnServer(): Promise<{ loggedOut: boolean }> {
  return apiFetch<{ loggedOut: boolean }>('/api/auth/logout', {
    method: 'POST',
  });
}

export function deleteMyAccount(): Promise<{ deleted: boolean }> {
  return apiFetch<{ deleted: boolean }>('/api/auth/me', {
    method: 'DELETE',
    body: JSON.stringify({ confirm: 'DELETE' }),
  });
}
