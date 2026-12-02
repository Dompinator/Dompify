import heroEmeraldHex from '../assets/images/rds_hero_emerald_hex_1796218562113.jpg';
import coverEmeraldShield from '../assets/images/rds_channel_cover_emerald_1796218562921.jpg';
import coverPodcastMic from '../assets/images/rds_channel_cover_podcast_1796218561967.jpg';
import type { CoverType } from '../types/rds';

export const RDS_IMAGES = {
  heroEmeraldHex,
  coverEmeraldShield,
  coverPodcastMic,
};

export function getCoverImage(coverType: CoverType): string {
  if (coverType === 'podcast_mic') {
    return coverPodcastMic;
  }
  if (coverType === 'hex_grid') {
    return heroEmeraldHex;
  }
  return coverEmeraldShield;
}
