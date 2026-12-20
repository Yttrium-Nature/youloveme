# 信纸用的两款字体

| 文件 | 字族 | 用途 | 许可 |
| --- | --- | --- | --- |
| `great-vibes.woff2` | Great Vibes | 拉丁字母的花体（"To Dr. Du" 与括号里的英文） | SIL Open Font License 1.1（`OFL-GreatVibes.txt`） |
| `ma-shan-zheng-subset.woff2` | Ma Shan Zheng | 汉字行书 | SIL Open Font License 1.1（`OFL-MaShanZheng.txt`） |

两款都取自 Google Fonts（https://fonts.google.com/specimen/Great+Vibes 、
https://fonts.google.com/specimen/Ma+Shan+Zheng），只下到本地，运行时不连 Google。

`ma-shan-zheng-subset.woff2` 是用 Google Fonts 的 `text=` 参数按信里实际出现的 59 个汉字裁出的子集
（完整字表见下）。**如果信的内容改了，这个子集要重新生成**，否则新出现的字会掉回系统字体：

```
。不个么了令以你入全公分到十占口只可吗吧呀命喜在址声密将已开得怎惊想我投搜有样特独现球生的网请起输过这进都里钟钥集音，
```

重新生成：把上面这串（改成新文本里的汉字）做 URL 编码，请求
`https://fonts.googleapis.com/css2?family=Ma+Shan+Zheng&text=<编码后的字>`，
取第一条 `@font-face` 里的 woff2 地址下载覆盖即可。

在 `css/style.css` 里两者被合并成同一个家族名 `LetterScript`，用 `unicode-range`
让拉丁走花体、汉字落到行书，这样 crumple 的 canvas 只认一个字体名也能两种字形都有。

## 第 8 关许愿字用的完整版

| 文件 | 用途 | 许可 |
| --- | --- | --- |
| `MaShanZheng-Regular.ttf` | troika-three-text 生成 SDF 文字（许愿那串绕树的字） | SIL Open Font License 1.1（`OFL-MaShanZheng.txt`） |

许愿的内容是当场输入的，没法预先裁子集，所以这里是**完整字表**的 ttf（5.8 MB，约 6700 字），
同样取自 Google Fonts 仓库（google/fonts，`ofl/mashanzheng`）。
troika 会把它丢进 worker 里解析一次，之后每个字的 SDF 复用。
