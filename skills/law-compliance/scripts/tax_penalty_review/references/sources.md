# 来源、版本与完整性记录

统一获取/联网核验日期：2026-10-13（UTC）。以下仅采用用户上传及政府/税务机关官方发布来源。网页“有效性”是获取当日显示状态，不保证未来不变。法律适用说明见 [legal-context.md](legal-context.md)。

## 核心版本

- 正式文件：国家税务总局关于发布《全国税务行政处罚裁量基准（2026年版）》的公告
- 文号：国家税务总局公告2026年第20号
- 成文：2026-09-28；施行：2026-11-01
- 获取当日状态：尚未生效
- 正式附件1：9类66项；工作表Sheet1，277行×7列，包含项目补充说明及末尾8条附注
- 本包结构化数据以用户上传原表为提取源，官方附件用于独立比对。不得替换成2026年7月征求意见稿或旧区域基准

## 用户原件与官方附件比对

用户上传文件名称：全国税务行政处罚裁量基准（ 2026年版 ）.xls。

随包保存为 `sources/original-upload-2026-benchmark.xls`，字节数94720，SHA-256：

`5378b5b8b449415267342827f15d5c26c11e91e82396a6a9bfd6d9bcd227c5b9`

上海市税务局官方附件保存为 `sources/official-shanghai-2026-benchmark.xls`，字节数94720，SHA-256：

`cc7dea6cd82bbf2f83c536ee33af0d2251d8bad993f200925f0ab58e6c4ab343`

核验方法：使用xlrd分别打开两份文件，比较工作表数量/名称、全部277×7个单元格值、合并区域列表；全部一致。两份SHA不同，故仅确认表格内容同版，不能称为字节级同一文件；未推定全部差异只源于文件元数据。官方附件是传统Excel二进制文件，按`.xls`处理，不凭网站展示名猜为`.xlsx`。

## 公告、附件与行使规则

| 编号 | 官方来源及核验内容 | 随包文件/保存方式 |
|---|---|---|
| S01 | [总局法规库2026年第20号公告](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5252754/content.html)：发布主体、正式文号、尚未生效状态、完整六条公告、两个附件 | `sources/official-announcement-2026-20.txt`，正文文本摘录 |
| S02 | [上海市税务局转载公告](https://shanghai.chinatax.gov.cn/zzzb/zcwj/202610/t481674.html)：同文号同成文日，2026-10-08发布，状态尚未生效 | `sources/official-announcement-2026-20-shanghai.html`，原始网页快照 |
| S03 | [上海官方附件1 XLS](https://shanghai.chinatax.gov.cn/zcfw/zcfgk/swzsgl/202610/P020261008577408129962.xls)：逐格核对用户原件 | `sources/official-shanghai-2026-benchmark.xls`，原始二进制 |
| S04 | [上海官方附件2 WPS](https://shanghai.chinatax.gov.cn/zcfw/zcfgk/swzsgl/202610/P020261008577408331316.wps)：8项轻微不罚清单 | `sources/official-minor-nonpunishment-2026.wps`及同名`.txt`；原件+正文提取 |
| S05 | [总局政策解读](https://fgk.chinatax.gov.cn/zcfgk/c100015/c5252757/content.html)，政策法规司2026-09-28：9类66项、14项首违与8项轻微、金额/占比因素、引用及时间衔接 | 官方解读，仅辅助理解，不作独立处罚依据 |
| S06 | [上海转载政策解读](https://shanghai.chinatax.gov.cn/zcfw/zcjd/202610/t481675.html)，2026-10-08：与总局解读交叉核对 | `sources/official-interpretation-2026-20-shanghai.html`，原始网页快照 |
| S07 | [税务行政处罚裁量权行使规则](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5194694/content.html)，2016年第78号，2018年第31号修改：不单独引用、法定调整、时效、告知/申辩/听证、集体审议等 | `sources/official-discretion-rules-2016-78-current.txt`，包含网页修改说明与27条整合正文；官方标注已修改 |
| S08 | [互联网平台处罚2025年第22号联合公告](https://fgk.chinatax.gov.cn/zcfgk/c100012/c5243496/content.html)：期限内改正不罚、严重情形、停业权限和配套措施；官方标注全文有效 | `sources/official-platform-penalty-2025-22.txt`，全文正文摘录 |
| S09 | [互联网平台企业涉税信息报送规定](https://fgk.chinatax.gov.cn/zcfgk/c100010/c5241238/content.html)，国务院令第810号，2025-06-20：第十条处罚、第十二条施行前信息与适用范围等 | [上海官方转载](https://shanghai.chinatax.gov.cn/zzzb/zcwj/202506/t476759.html)原始快照 `sources/official-platform-regulation-810-shanghai.html` |

获取方法说明：总局法规库正文通过网页读取核验；部分总局页面直接文件下载返回HTTP403，因此公告网页快照及两个附件采用上海市税务局的官方转载/附件。该技术差异不影响已经进行的总局正文联网核验。附件2文本从WPS的Unicode正文提取，保留文字内容，单元格分隔改为竖线、行分隔改为换行；原件是最终校对依据。网页正文摘录删除导航、登录框和页脚，不添加新条文。保存的HTML是原始存档，可能包含网站脚本/外部资源链接；离线技能和计算程序无需打开或执行这些网页脚本。

## 上位法与相关规章定位索引

下列为已联网定位的官方来源，不宣称随包包含每部法规的全部历史版本。全部66项的“法定依据”原文已随原始表、结构化规则及逐项参考页保存；个案还应到原站核验适用时点、修改说明及相关完整条文。

| 文件 | 官方链接 | 本技能主要用途 |
|---|---|---|
| 中华人民共和国行政处罚法（2021年修订） | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100009/c5211778/content.html) | 第5、16、28—38、40、43—45、57—59、63—65条等；过罚相当、不罚/从轻减轻、证据及程序 |
| 中华人民共和国税收征收管理法 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100009/c5195081/content.html) | 第60—70等具体行为；第62条对应16/17项、第68条对应25项、第86条税收处罚时效、第88条争议救济区分 |
| 中华人民共和国税收征收管理法实施细则 | [税务总局官网](https://www.chinatax.gov.cn/chinatax/n810214/c102374/c102377/c102378/c3575330/content.html) | 具体行为与法定幅度；官方整合文本记载2016年第666号令修正 |
| 中华人民共和国社会保险法 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100009/c5192937/content.html) | 第86条对应第30项；官方页面2018-12-29修正文本 |
| 中华人民共和国发票管理办法 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100010/c5195084/content.html) | 发票类法定行为和处罚，与其实施细则及基准共同核对 |
| 中华人民共和国发票管理办法实施细则 | [总局法规库第56号令及整合正文](https://fgk.chinatax.gov.cn/zcfgk/c100011/c5221006/content.html) | 2024-01-15修改，2024-03-01施行；尤其第42项有关逃避缴税/虚开发票衔接 |
| 税务登记管理办法 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100011/c5195247/content.html) | 第7号令发布、第36/44/48号令修正的整合版本 |
| 非居民承包工程作业和提供劳务税收管理暂行办法 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100011/c5196266/content.html) | 第19号令；对应基准第10项 |
| 税收票证管理办法 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100011/c5195225/content.html) | 第28号令、第48号令修改；对应第59项；不是已废止的1998年同名文件 |
| 纳税担保试行办法 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100011/c5195206/content.html) | 第11号令；对应第60—62项 |
| 涉税专业服务管理办法（试行） | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100011/c5239044/content.html) | 第58号令，2025-05-01施行；对应第63—65项，不混用旧监管办法 |
| 互联网平台企业涉税信息报送规定 | [总局法规库](https://fgk.chinatax.gov.cn/zcfgk/c100010/c5241238/content.html) | 第810号令，第10条对应第66项；与2025年第22号联合公告衔接 |

法律条文、公告及法规的标题、文号、正文按官方来源保留。技能的映射、验证逻辑、示例输入和解释性文字是独立辅助内容，均不得冒充官方裁量决定或具有约束力的法律解释。

## 后续维护

1. 核对国家税务总局正式公告和法规库状态；不要只依搜索摘要或网页标题。
2. 下载新原件，记录获取时间、文号、施行时间和SHA-256；保留旧原件供历史案件对照。
3. 逐项比较处罚依据、条件、连接词、金额、次数、例外及全部附注；更新规则、说明和边界测试。
4. 对新旧规则冲突、权限及法定调整先人工审查，再改变脚本规则；不能用“更新数据”绕过法律复核。
5. 未经测试和核验不将包内日期改成“最新”。本包没有自动拉取、自动执法或对外提交能力。

## 随包原件和补充文件哈希

以下仅用于检测文件变化；哈希一致不证明法律解释正确。生成日期2026-10-13。

| 文件 | 字节数 | SHA-256 |
|---|---:|---|
| `sources/official-announcement-2026-20-shanghai.html` | 31893 | `b9cbcb5346e288bc2ef9be9bbc969143d92d622a475f643ff069679f574d84f2` |
| `sources/official-announcement-2026-20.txt` | 3119 | `40ecc68decc7e59f10e06a9a59dc54e119626215a49bdfdb6fa26d52e1a13605` |
| `sources/official-discretion-rules-2016-78-current.txt` | 9034 | `ef1c0fe469080c486b4a181f44dbc7aa2c09f71896bfddb2d4f452a1fea10781` |
| `sources/official-interpretation-2026-20-shanghai.html` | 37408 | `476dbbf83024be9b7d67ededf35ff65c50c7eedf64d44625a691c22d1c5be57a` |
| `sources/official-minor-nonpunishment-2026.txt` | 2314 | `3e6f782e3f65013ee9721a51004523cda42df1c73ec7c0757b28353f5558c072` |
| `sources/official-minor-nonpunishment-2026.wps` | 20992 | `a8f108a6dee02fe7b1bce654bf77fd27e8036a89328943f0a57ba3319ff83f95` |
| `sources/official-platform-penalty-2025-22.txt` | 2785 | `480d4f6c734baed3861097714525d2ff5a1aaa470415d9f301c47cd9f742bcbf` |
| `sources/official-platform-regulation-810-shanghai.html` | 33533 | `f58e2fd8de5b0700603e4ad399f71bbd3ea2f0f297e46197f8f4f923ad5301bc` |
| `sources/official-shanghai-2026-benchmark.xls` | 94720 | `cc7dea6cd82bbf2f83c536ee33af0d2251d8bad993f200925f0ab58e6c4ab343` |
| `sources/original-upload-2026-benchmark.xls` | 94720 | `5378b5b8b449415267342827f15d5c26c11e91e82396a6a9bfd6d9bcd227c5b9` |
