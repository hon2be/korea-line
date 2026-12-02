import { deg } from './core/math.js';

// 해가 어느 쪽에서 비추는지. +Z 기준으로 +X 쪽으로 잰 각도라는 뜻
export const SUN_AZIMUTH = deg(38);
export const SUN_DIR_XZ = [Math.sin(SUN_AZIMUTH), Math.cos(SUN_AZIMUTH)];
