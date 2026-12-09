/**
 * 图表入口与离线地图（SPA-30r）
 *
 * 列表页挂载时探测 `{prefix}/charts`：
 * - 无数据（空数组 / 非数组 / 请求失败）就不显示图表按钮，避免每个列表多一个空入口；
 * - 有数据时才算「有图表」，点击后才真正加载并渲染；
 * - 含 `series.type=map` 时注册离线中国地图（`ensureChinaMap`），不引用在线地图服务。
 */
import { isMapSeries } from '@newlifex/cube';

/**
 * 图表列表中的某一项是否含地图系列
 *
 * @param option 单个图表 option
 * @returns 任一 `series.type=map` 时返回 true
 */
export function hasMapSeries(option: unknown): boolean {
  const chart = option as { series?: unknown } | null | undefined;
  return Array.isArray(chart?.series) && (chart!.series as Array<unknown>).some((one) => isMapSeries(one));
}

/**
 * 判断 `/charts` 返回值是否含可展示图表
 *
 * @param payload 后端响应（数组即 ECharts option 列表，无数据时为空数组）
 * @returns 至少一项图表时返回 true
 */
export function hasChartData(payload: unknown): boolean {
  return Array.isArray(payload) && payload.length > 0;
}

/**
 * 探测图表接口，失败按「无图表」处理
 *
 * @param load 加载函数（通常为 `api.page.getChartData(type)`）
 * @returns 是否含图表；不抛错
 */
export async function probeCharts(load: () => Promise<unknown>): Promise<boolean> {
  try {
    return hasChartData(await load());
  } catch {
    return false;
  }
}

/**
 * 图表列表是否需要注册中国地图
 *
 * @param charts 图表 option 列表
 * @returns 任一图表含 `series.type=map` 时返回 true
 */
export function chartsNeedMap(charts: unknown[]): boolean {
  return charts.some((item) => hasMapSeries(item));
}
