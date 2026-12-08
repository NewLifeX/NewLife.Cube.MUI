import { describe, expect, it } from 'vitest';
import { chartsNeedMap, hasChartData, probeCharts } from '@/utils/chartGate';
import { hasMapSeries, normalizeMapChartOption, toProvinceShortName } from '@/utils/chinaMap';

describe('图表入口按数据出现', () => {
  it('只有非空数组才算有图表', () => {
    expect(hasChartData([{ series: [] }])).toBe(true);
    expect(hasChartData([])).toBe(false);
    expect(hasChartData(null)).toBe(false);
    expect(hasChartData({ data: [{}] })).toBe(false);
  });

  it('探测失败按无图表处理，不抛错', async () => {
    expect(await probeCharts(async () => [])).toBe(false);
    expect(await probeCharts(async () => [{ series: [] }])).toBe(true);
    expect(await probeCharts(async () => Promise.reject(new Error('404')))).toBe(false);
  });
});

describe('离线中国地图', () => {
  it('省份全称归一为 GeoJSON 简称', () => {
    expect(toProvinceShortName('广东省')).toBe('广东');
    expect(toProvinceShortName('内蒙古自治区')).toBe('内蒙古');
    expect(toProvinceShortName('广西壮族自治区')).toBe('广西');
    expect(toProvinceShortName('北京市')).toBe('北京');
    expect(toProvinceShortName('香港特别行政区')).toBe('香港');
    expect(toProvinceShortName('广东')).toBe('广东');
    // 无法识别的名称原样返回
    expect(toProvinceShortName('未知地区')).toBe('未知地区');
  });

  it('识别地图系列并按简称归一数据，非地图系列不受影响', () => {
    const option = {
      visualMap: { min: 0, max: 3 },
      series: [
        { type: 'map', map: 'china', data: [{ name: '广东省', value: 2 }] },
        { type: 'scatter', coordinateSystem: 'geo', data: [{ name: '广州', value: [113.2, 23.1] }] },
      ],
    };
    expect(hasMapSeries(option)).toBe(true);
    const normalized = normalizeMapChartOption(option) as typeof option;
    expect(normalized.series[0].data).toEqual([{ name: '广东', value: 2 }]);
    // 散点按经纬度打点，城市名不做省名归一
    expect(normalized.series[1].data).toEqual([{ name: '广州', value: [113.2, 23.1] }]);
    // 不修改入参
    expect(option.series[0].data[0].name).toBe('广东省');
  });

  it('无地图系列时数据保持不变', () => {
    const option = { series: [{ type: 'bar', data: [1, 2] }] };
    expect(hasMapSeries(option)).toBe(false);
    expect(normalizeMapChartOption(option)).toEqual(option);
    expect(chartsNeedMap([option])).toBe(false);
    expect(chartsNeedMap([{ series: [{ type: 'map' }] }])).toBe(true);
  });
});
