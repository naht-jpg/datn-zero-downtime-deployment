import { Profile } from '../../profile/models/profile.model';

export interface Article {
  slug: string;
  title: string;
  description: string;
  body: string;
  tagList: string[];
  createdAt: string;
  updatedAt: string;
  favorited: boolean;
  favoritesCount: number;
  author: Profile;
  viewsCount?: number; // v3.0.0
  bookmarked?: boolean; // v3.0.0
}
