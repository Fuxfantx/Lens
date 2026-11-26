# 隐私说明

题名镜是纯静态页面，没有账号系统、后端服务、广告或访问统计。

## 会向外部服务发送什么

- Crossref / OpenAlex：检索标题、DOI 或关键词。
- DOAJ：期刊 ISSN。
- Europe PMC：论文 DOI。
- Wikidata：论文 DOI 或期刊 ISSN。
- easyScholar：期刊名称和你的 Secret Key（仅在你配置 Key，并打开或悬停论文时）。
- SCImago：从公开 GitHub 镜像下载 CSV 文件；请求会发往 GitHub。
- WoS 导出文件：只在浏览器内存中读取，不上传。

这些外部服务可能记录请求。它们各自的隐私政策和条款适用，本站无法控制。

## 本机保存什么

- easyScholar Key：以加密形式保存在浏览器的 localStorage，解密密钥保存在 IndexedDB。保存后页面不会再次显示 Key。
- 悬停预加载开关：仅将开关状态保存在 localStorage。
- SCImago 数据：可能缓存在浏览器的 IndexedDB 中，用于避免重复下载。
- 当前检索词和选中条目会写入地址栏（`q`、`kind`、`item`），便于刷新或分享；筛选和排序状态只保存在页面内存中。

清除站点数据会一并删除本机保存的 Key、开关状态和缓存。

## 安全边界

easyScholar 的查询接口只支持 GET，Key 会出现在发往 easyScholar 的网络请求 URL 中。开发者工具、浏览器扩展、恶意脚本或能够读取本机浏览器数据的人，仍可能取得 Key。这里只能提高随手查看的门槛，不能提供绝对保密。

请使用自己的 Key，不要在公开 Issue、截图或共享设备中暴露它。

## 联系

项目地址：<https://github.com/Fuxfantx/Lens>
