/**
 * 离线中国地图（SPA-30r）。
 *
 * 省份名归一已上收到 `@newlifex/cube`，各皮肤同一份口径；本文件只保留 MUI 宿主相关部分：
 * GeoJSON 从 `src/assets/china.json` 按需加载并缓存，注册回调由调用方注入。
 */
import { CHINA_MAP_NAME, normalizeMapOption } from '@newlifex/cube';

export {
  CHINA_MAP_NAME,
  PROVINCE_FULL_NAMES,
  toProvinceShortName,
  normalizeProvinceName,
  isMapSeries,
  isMapChartEmpty,
} from '@newlifex/cube';

/**
 * 地图 option 归一（地名转简称、补 geo 组件让经纬度散点有坐标系）。
 *
 * 历史调用名，等价于共享包的 normalizeMapOption。
 *
 * @param option 原始 ECharts option
 * @returns 归一后的 option；非地图图表原样返回
 */
export function normalizeMapChartOption(option: unknown): unknown {
  return normalizeMapOption(option as Record<string, unknown>);
}

/**
 * 图表项是否含地图系列。
 *
 * @param option 单个图表 option
 * @returns 任一 `series.type=map` 时返回 true
 */
export function hasMapSeries(option: unknown): boolean {
  const chart = option as { series?: unknown } | null | undefined;
  return Array.isArray(chart?.series) && (chart.series as Array<Record<string, unknown>>).some((one) => one?.type === 'map');
}

/** GeoJSON 注册回调（由调用方注入 ECharts registerMap） */
export type MapRegistrar = (name: string, geoJson: unknown) => void;

/** 已加载的 GeoJSON 缓存：同一会话内只拉一次 */
let chinaGeoCache: unknown = null;

/**
 * 注册中国地图（按需加载，离线数据不走网络）
 *
 * @param register ECharts registerMap
 * @returns 注册成功返回 true；加载失败返回 false（图表仍显示，只是没有底图）
 */
export async function ensureChinaMap(register: MapRegistrar): Promise<boolean> {
  try {
    if (!chinaGeoCache) {
      const mod = (await import('@/assets/china.json')) as unknown;
      chinaGeoCache = (mod as { default?: unknown })?.default ?? mod;
    }
    register(CHINA_MAP_NAME, chinaGeoCache);
    return true;
  } catch {
    return false;
  }
}
