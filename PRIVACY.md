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

## 为什么没有账号和统计

题名镜不需要登录，也不加载第三方访问统计脚本。只有在你主动检索、打开论文、加载 SJR 或配置 Key 时，浏览器才会请求上述服务。

## 你可以怎么做

- 不配置 easyScholar Key，也可以使用检索、WoS 导入和 RIS 导出。
- 关闭“悬停预加载”，可避免鼠标悬停时提前请求期刊指标。
- 使用浏览器的站点数据清理功能，可删除本机保存的 Key、开关和缓存。

## 联系

项目地址：<https://github.com/Fuxfantx/Lens>
