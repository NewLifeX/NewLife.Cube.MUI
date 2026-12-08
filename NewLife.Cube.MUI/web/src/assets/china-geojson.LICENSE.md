# 中国地图 GeoJSON 数据来源与许可

本目录下的 `china.json` 是中国省级行政区划边界（FeatureCollection，35 个要素，含南海诸岛），
用于地区页图表（SPA-30r）的离线地图渲染。**不得替换为任何在线地图服务的动态请求。**
地区页散点打点只使用后端返回的经纬度，不引入在线底图或瓦片服务。

## 来源

- 项目：`china-geojson`（https://github.com/antvis/china-geojson）
- 文件：`src/geojson/china.json`
- 版权：AntV / 蚂蚁集团（antvis）
- 许可：MIT License（见 https://github.com/antvis/china-geojson 仓库 LICENSE）

## 复制约定

- 复制自上游 `src/geojson/china.json` 原文，未做任何几何裁剪；仅在本仓库随包静态发布。
- `china.json` 内各省级要素的 `properties.name` 为简称（如「北京」「内蒙古」），
  与地区实体省名的对应关系由 `src/utils/chinaMap.ts` 的 `toProvinceShortName` 负责归一。
- 升级该文件时请同步确认 `properties.name` 仍为简称，并更新本说明中的上游版本信息。
