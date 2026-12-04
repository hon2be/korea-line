import { deg } from './core/math.js';

// 해가 어느 쪽에서 비추는지. +Z 기준으로 +X 쪽으로 잰 각도라는 뜻
export const SUN_AZIMUTH = deg(38);
export const SUN_DIR_XZ = [Math.sin(SUN_AZIMUTH), Math.cos(SUN_AZIMUTH)];

// 실시간 날씨 JSON 을 받아 올 주소. 비워 두면 빌드에 들어간 assets/weather/latest.json 을 쓴다는 뜻.
// 기상청 인증키는 여기 적지 않는다(공개 저장소). 키는 중계 쪽(서버리스·크론)만 갖는다는 뜻
export const WEATHER_ENDPOINT = '';
