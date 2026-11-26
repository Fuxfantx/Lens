# 题名镜 · Title Lens

按标题查找论文，查看作者、发表日期、开放获取信息和期刊指标。纯静态页面，可直接部署在 GitHub Pages。

在线使用：[https://lens.1deal.cc/](https://lens.1deal.cc/)

## 功能

- 标题模糊检索与 DOI 精确检索。
- 作者、机构、通讯作者、ORCID、摘要、关键词、卷期页和日期。
- 点击关键词/主题标签，按该词检索另一批论文。
- 开放获取状态、DOAJ 标识和全文链接。
- Europe PMC 的 PMID/PMCID、被引和 OA 信息。
- Wikidata 的论文/期刊条目链接。
- 可选 SCImago SJR 数据。
- 可选 easyScholar 期刊指标；显示接口返回的官方与自定义字段。
- 本地 WoS 导出文件导入。
- 详情页支持 Zotero Connector 保存当前论文，并可下载单篇 RIS。
- 顶部可下载当前筛选结果的 RIS。
- 按开放获取、DOAJ、年份和文献类型筛选。
- 无账号、无后端、无广告、无统计。

## 数据与边界

题录来自公开数据源，**可能存在缺漏、延迟、字段不一致或匹配错误**。本页面不是 Web of Science、CSSCI、CSCD、EI 或任何数据库的官方检索界面，也不构成收录、分区或质量证明。请以来源机构和正式文件为准。

期刊指标是期刊级数据，不是文章级结论。easyScholar 的返回内容取决于用户自己的 Key 和账号权限。

## easyScholar Key

在页面右上角的 **easyScholar** 中填入自己的 Secret Key。没有 Key 时，检索和其他来源仍可使用。

Key 只保存在本机；页面 URL、页面内容和输入框中不会显示已保存的 Key。刷新页面后会自动恢复。点击“清除”会删除本机保存。

### 安全边界

easyScholar 的查询接口只支持 GET，Key 会出现在发往 easyScholar 的网络请求 URL 中。开发者工具、浏览器扩展、恶意脚本或能够读取本机浏览器数据的人，仍可能取得 Key。这里只能提高随手查看的门槛，不能提供绝对保密。

请使用自己的 Key，不要在公开 Issue、截图或共享设备中暴露它。

更多说明见 [PRIVACY.md](PRIVACY.md)。

## SCImago SJR

SJR 是可选功能。首次点击“加载”时，页面会从公开镜像下载约 11 MB 的 SCImago 2024 CSV，并缓存在当前浏览器的 IndexedDB 中。之后如果本机已有缓存，SJR 会在打开论文时自动恢复。点按右上角刷新时，若本机已有缓存会同步最新 CSV；没有缓存则重新加载页面。仓库不包含这份数据。

SCImago 数据按非商业使用并引用的条件使用。页面无商业服务。数据可能更新滞后，期刊匹配也可能失败。

## Europe PMC 与 Wikidata

Europe PMC 接口有时响应较慢或不可用。若 OpenAlex 提供了 PMID/PMCID，页面会先显示 Europe PMC 记录链接；被引和 OA 信息可能稍后才出现，也可能缺失。

Wikidata 查询同样依赖外部接口，可能超时或没有对应条目。

## 许可

代码和文档采用 MIT-0，版权持有人为 `Title Lens Authors`，见 [LICENSE](LICENSE)。

数据来源和归属见 [SOURCES.md](SOURCES.md)。仓库不包含第三方数据库的派生数据；运行时加载的数据仍受各自来源条款约束。
