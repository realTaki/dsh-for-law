# 忠实提取数据说明

## 内容与范围

- `rules.json`：完整66事项、269阶次、4条事项内补充合并行和8条全表附注
- `source_rows.json`：工作表279行×7列的原始值、原始单元格类型、合并后值及每个值的锚点；包含最后2行仅格式空行
- `index.json`：9类与66事项的检索目录、引用路径、阶次数及来源位置
- `extraction_report.json`：提取断言、输入SHA256和71份生成文件中的70份内容SHA256（报告不自我计算哈希）
- `source_validation.json`：独立逐单元格校验及与另存官方XLS的内容比较结果；与是否法律适用无关

本目录仅是上传文件的忠实结构化表示。对案件适用、证据、时间效力及金额计算的处理应查阅Skill入口和相应运行脚本。原始措辞不因摘要、检索或计算而被改写。

## rules.json

顶层为对象：

```json
{
  "metadata": {},
  "items": [],
  "notes": [],
  "notes_original": "附注：\n1.……"
}
```

`metadata`含格式版本、源文件SHA256、源字节数、工作表名、原始列名、统计、分类及提取原则。

每个`items[]`包含：

- `id`：1至66的整数检索号。第58项原序号为文本`58\n`，该原值仍在`source_cells.id.raw_value`中
- `category`、`title`、`legal_basis`：对应合并单元格的完整原文字符串；不去除原有换行
- `tiers`：真正的裁量阶次列表，保持Excel顺序
- `supplementary_rules`：E:G横向合并行列表，与阶次分开。第19、20、21、23项各有一行；第23项同一行含两句话，未拆分或丢弃第二句
- `source`：本事项整体来源
- `source_cells`：分类、序号、事项、法定依据各自的原值及合并锚点
- `reference`：对应逐事项Markdown的包内相对路径

每个`tiers[]`包含：

- `id`：`事项号-顺序号`，例如`16-1`；顺序号从1开始，不等于法律阶次等级
- `level`、`condition`、`standard`：E、F、G列的完整原文；不把“可以”变为“应当”
- `source`、`source_cells`：本行来源、E/F/G各自单元格定位
- `raw_values`：本行原始7列。原合并区域中非锚点的空白仍为空白，不任意向下填充

每个`supplementary_rules[]`包含`id`（如`19-s1`）、`text`完整原文、`source`、`source_cell`、`raw_values`。

每个`notes[]`包含`id`（1至8）、`text`（含原编号及原有末尾换行）、`source`、`source_cell`、`character_start`、`character_end`。字符位置为Python/Unicode字符串索引，从0开始，结束位置不含。`notes_original`是整个A277原始单元格的完整值，可以逐字回拼校验。

## 来源结构

每个`source`对象包含：

- `file`：包内原XLS路径
- `sheet`：原工作表名
- `row_start`、`row_end`：Excel行号，从1开始，含结束行
- `excel_rows`：此记录所有Excel行号
- `range`：覆盖本记录的完整原始列范围，如`A72:G76`
- `merge_ranges`：与本记录行范围相交的原合并区域，包含来自事项层的A:D纵向合并范围

每个单元格追溯对象包含：

- `address`：正在描述的坐标，如`D73`
- `column`：Excel列号，从1开始
- `column_key`：对应标准字段名
- `raw_value`：该坐标在XLS中的原始缓存值
- `raw_cell_type`：xlrd类型号（0空、1文本、2数字、3日期、4布尔、5错误、6仅格式空白）
- `effective_value`：只依据原XLS声明的合并范围，读取锚点的值；不对普通空白向下填充
- `anchor_address`：值实际所在坐标
- `merge_range`：合并范围，无合并时为null

XLS中的字节级信息仍由`sources/original-upload-2026-benchmark.xls`原件完整保留；JSON不声称代替XLS的样式、打印设置等二进制信息。

## 维护与验证

日常查询不依赖xlrd。仅需要重新提取源文件时，在维护环境准备xlrd 2.x后执行：

```sh
python scripts/extract_source.py sources/original-upload-2026-benchmark.xls
python scripts/extract_source.py --check
```

`--check`只读、不写入，比较新提取结果与当前71个自动生成数据/引用文件；若源布局、条目数或内容变化，会失败并要求复核。它不会改写运行时评估覆盖文件、Skill入口、人工法源说明或本说明。

原始XLS：SHA256 `5378b5b8b449415267342827f15d5c26c11e91e82396a6a9bfd6d9bcd227c5b9`，94720字节。
