export interface Profile {
  username: string;
  bio: string | null;
  image: string | null;
  following: boolean;
}

/** v3.1.0: GET /api/profiles/:username/stats */
export interface ProfileStats {
  articlesCount: number;
  followersCount: number;
  followingCount: number;
  favoritesReceived: number;
  viewsReceived: number;
  joinedAt: string;
}
