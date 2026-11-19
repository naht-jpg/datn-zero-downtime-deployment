export interface User {
  email: string;
  token: string;
  username: string;
  bio: string | null;
  image: string | null;
  role?: string; // v3.0.0: 'user' | 'admin'
}
