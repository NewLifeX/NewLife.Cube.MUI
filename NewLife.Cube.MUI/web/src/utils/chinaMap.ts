/**
 * 离线中国地图工具（SPA-30r）
 *
 * 地区页 `/charts` 的 `series.type=map` 需要注册中国地图。GeoJSON 随仓库发布
 * （`src/assets/china.json`，来源 antvis/china-geojson，MIT），不引用任何在线地图服务。
 *
 * 地区库的省名是「广东省」「内蒙古自治区」全称，GeoJSON 用「广东」「内蒙古」简称，
 * 这里统一归一到简称，否则地图上不会有区域被着色。
 */

/** 地图注册名。与 ECharts map 类型、散点坐标系共用 */
export const CHINA_MAP_NAME = 'china';

/** 省全称 → 简称 */
const PROVINCE_SHORT: Record<string, string> = {
  北京市: '北京',
  天津市: '天津',
  上海市: '上海',
  重庆市: '重庆',
  河北省: '河北',
  山西省: '山西',
  辽宁省: '辽宁',
  吉林省: '吉林',
  黑龙江省: '黑龙江',
  江苏省: '江苏',
  浙江省: '浙江',
  安徽省: '安徽',
  福建省: '福建',
  江西省: '江西',
  山东省: '山东',
  河南省: '河南',
  湖北省: '湖北',
  湖南省: '湖南',
  广东省: '广东',
  海南省: '海南',
  四川省: '四川',
  贵州省: '贵州',
  云南省: '云南',
  陕西省: '陕西',
  甘肃省: '甘肃',
  青海省: '青海',
  台湾省: '台湾',
  内蒙古自治区: '内蒙古',
  广西壮族自治区: '广西',
  西藏自治区: '西藏',
  宁夏回族自治区: '宁夏',
  新疆维吾尔自治区: '新疆',
  香港特别行政区: '香港',
  澳门特别行政区: '澳门',
};

/** GeoJSON 内的省级简称（含南海诸岛），简称已是自身 */
const PROVINCE_SHORTS = new Set(Object.values(PROVINCE_SHORT).concat('南海诸岛'));

/**
 * 省名 → GeoJSON 简称
 *
 * @param name 省名（全称、简称均可）
 * @returns 简称；无法识别时原样返回
 */
export function toProvinceShortName(name: string): string {
  const text = (name ?? '').trim();
  if (!text) return text;
  const full = PROVINCE_SHORT[text];
  if (full) return full;
  const short = text.replace(/(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|省|市)$/u, '');
  return PROVINCE_SHORTS.has(text) ? text : PROVINCE_SHORTS.has(short) ? short : text;
}

/**
 * 把一个 ECharts option 中的地图系列归一为简称
 *
 * 只处理 `series.type === 'map'` 且 `data` 为数组的系列，其它图表原样返回。
 *
 * @param option 后端下发的 ECharts option
 * @returns 归一后的新 option（不修改入参）
 */
export function normalizeMapChartOption<T>(option: T): T {
  const chart = option as { series?: unknown } | null | undefined;
  if (!chart || !Array.isArray(chart.series)) return option;
  const series = (chart.series as Array<Record<string, unknown>>).map((item) => {
    if (!item || item.type !== 'map' || !Array.isArray(item.data)) return item;
    return {
      ...item,
      data: (item.data as Array<Record<string, unknown>>).map((row) => ({
        ...row,
        name: toProvinceShortName(String(row?.name ?? '')),
      })),
    };
  });
  return { ...(option as object), series } as T;
}

/**
 * 判断 option 是否包含地图系列
 *
 * @param option 后端下发的 ECharts option
 * @returns 含 `series.type=map` 时返回 true
 */
export function hasMapSeries(option: unknown): boolean {
  const chart = option as { series?: unknown } | null | undefined;
  return (
    Array.isArray(chart?.series) &&
    (chart!.series as Array<Record<string, unknown>>).some((item) => item?.type === 'map')
  );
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
