export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string | null;
  role: UserRole;
}

export interface ProfileDto {
  id: string;
  email: string;
  full_name: string | null;
  role: UserRole;
}
