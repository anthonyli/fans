---
name: ORIGIN 同行者
description: 为最早的 1000 位同行者制作的黑钛金属编号卡。
colors:
  gold: "#e5c497"
  selected: "#ebd2a8"
  error: "#ffc6af"
  ink: "#0d0e10"
  paper: "#f5ebd9"
  muted: "#b2aea5"
  line: "#d8ba8533"
  field: "#19191beb"
  button-ink: "#251a10"
typography:
  display:
    fontFamily: '"Cormorant Garamond", "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif'
    fontSize: "clamp(50px, 5.25vw, 83px)"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "0.07em"
  headline:
    fontFamily: '"Cormorant Garamond", "Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", serif'
    fontSize: "clamp(29px, 2.6vw, 44px)"
    fontWeight: 500
    lineHeight: 1.25
    letterSpacing: "0.04em"
  body:
    fontFamily: 'Manrope, "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: "15px"
    fontWeight: 500
    lineHeight: 1.7
  label:
    fontFamily: 'Manrope, "PingFang SC", "Microsoft YaHei", sans-serif'
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.65
rounded:
  number: "6px"
  hero: "7px"
  control: "8px"
  dialog: "16px"
spacing:
  grid: "8px"
  fields: "12px"
  nav: "36px"
components:
  button-hero:
    textColor: "{colors.button-ink}"
    rounded: "{rounded.hero}"
    padding: "0 27px"
  button-primary:
    textColor: "{colors.button-ink}"
    rounded: "{rounded.control}"
    padding: "11px 23px"
  button-outline:
    textColor: "#e4cfac"
    rounded: "{rounded.control}"
    padding: "9px 18px"
  input:
    backgroundColor: "{colors.field}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "11px 14px"
  number:
    backgroundColor: "#181819db"
    rounded: "{rounded.number}"
    textColor: "{colors.paper}"
  number-selected:
    backgroundColor: "{colors.selected}"
    textColor: "#16120b"
    rounded: "{rounded.number}"
  nav:
    textColor: "#ccc6bc"
  dialog:
    backgroundColor: "#171719"
    textColor: "{colors.paper}"
    rounded: "{rounded.dialog}"
    padding: "40px"
---

# Design System: ORIGIN 同行者

## Overview

**Creative North Star: "刻着你编号的黑钛收藏卡"**

六款卡面各有底色和星纹，共用同心刻度与玑镂花纹。转动卡片，光线沿烫金边缘移动，四位编号始终是卡面的一部分。

选号、核验和账单保持平面排版。留出足够的空白，让人能看清编号、金额和操作结果。

**Key Characteristics:**
- 默认黑钛卡面配暖金刻线
- 宋体题字与等宽数字
- 选号后立即预览卡面

## Colors

金色用于星标、焦点和主要操作，浅金实底表示已选号码。墨黑背景上用暖白显示关键信息，暖灰补充说明。错误提示用浅杏色。

六境卡册依次为凝气（黑钛）、筑基（青绿）、结丹（琥珀金）、元婴（酒红）、化神（深蓝）、问鼎（紫金）。切换卡面时，页面和操作按钮保留黑金配色。

**The 选号反馈 Rule.** 已选号码用浅金底深色字，不能选的号码降低亮度并加删除线。

## Typography

品牌和编号用 Cormorant Garamond，中文题字用宋体。操作和解释用 Manrope 与苹方，数字开启等宽排列。手机主标题缩至 38–54px，说明段落通常为 14px，输入框为 16px。

## Layout

桌面主区最宽 1490px，左侧文案和右侧卡片各占 41% 和 59%。821–1100px 时调至 44% 和 56%。820px 及以下改为单列，先看卡，再读邀请或操作表单。号码始终排五列，列距从 8px 缩至 6px，在 365px 及以下缩至 4px。

首页主区下方依次放六境卡册和分红规则。桌面六张缩略图排成一行，分红示例与权重表左右并列。820px 及以下卡册改为每行三张，示例放在表格上方。

创作者端顶部横幅左侧显示席位和邀请操作，右侧展示卡面。下方是可搜索、筛选的成员名单。740px 及以下每名成员的信息分两行显示。专属邀请在右侧面板中填写，面板最宽 470px。

## Elevation & Depth

卡下的椭圆软影衬出悬浮感。主按钮用斜向金色渐变和内侧亮边。核验与账单明细用细线分行，弹窗用暗色遮罩。

## Shapes

八向星同时出现在品牌和凝气卡面。号码格、按钮和输入框用小圆角，弹窗圆角较大。桌面“我的收益”用细金边胶囊，手机去掉外框，460px 及以下隐藏收益图标。

## Components

- **首页导航** “分红规则”跳转到页内示例和权重表，旁边保留“贡献证明”和“我的收益”。“计划说明”放在页脚。
- **六境卡册** 用细金框标出当前预览。点击缩略图只切换样卡，实际境界由授予和贡献决定。
- **身份卡** 支持拖动、键盘操作和翻面。卡背的条码供公开查询。开启减少动态时停用自动运动和过场动画。
- **操作** 主按钮悬停时提亮并上移 2px，次按钮描边。键盘焦点用 2px 金色轮廓，向外留 5px。
- **选号** 号码格高度至少 44px。点击后同步更新卡面，预览阶段保留“样卡”标记。
- **登记** 深色输入框配细边，错误提示紧跟相关操作。弹窗在手机上缩小内边距。
- **凭证** 当前标签用金字和下划线标出。贡献说明使用多行文本框，可填写作品链接，下方输入查询密码。

## Do's and Don'ts

- **Do** 保留编号前导零，让号码格和卡面显示一致。
- **Do** 在卡片下方保留明确的翻面操作。
- **Don't** 在可分享的卡面上展示联系方式、金额或转账记录。
- **Don't** 把卡面花纹铺到表单和账单文字下方。
