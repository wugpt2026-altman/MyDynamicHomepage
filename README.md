# MyDynamicHomepage

个人网址导航工作台。GitHub Pages 托管静态前端，GitHub Contents API 直接读写 main 分支的 `links.json`；无需数据库、服务器或定时保活。

## 部署

1. 进入本仓库 **Settings → Pages**。
2. Build and deployment 中选择 **Deploy from a branch**。
3. Branch 选择 **main / (root)**，点击 Save。
4. 等待 GitHub Pages 完成部署，访问其页面地址。

## 使用

- 浏览模式：不需要登录。自动读取 GitHub 上最新的 JSON；如 API 暂时不可用，则显示 Pages 部署快照并提示。
- 编辑模式：点击右上角「编辑模式」，输入只授权本仓库的 fine-grained personal access token。
- 添加、编辑、删除、置顶、排序、管理分类等操作会直接创建一次 Git commit。保存成功后才刷新本地数据。
- 下载 JSON 备份；导入备份将替换全部分类和网址，需要确认。
- 多设备编辑：通过文件 SHA 检测并发修改。发生冲突时，先刷新，检查其他设备修改后重做本次编辑。

## 创建 Token

打开 https://github.com/settings/personal-access-tokens/new 。

- Token name：MyDynamicHomepage
- Expiration：建议 30 或 90 天；过期后重新创建
- Resource owner：wugpt2026-altman
- Repository access：Only select repositories，仅选 MyDynamicHomepage
- Repository permissions → Contents：Read and write
- Metadata：保持自动提供的只读权限
- 不必授权其他仓库、工作流或管理员权限

Token 仅保留在当前网页 JavaScript 内存中，刷新/关闭页面或退出编辑模式即失效（不会撤销 GitHub 上的 Token）。不要提交到仓库、聊天或截图。浏览器内凭证并非绝对安全；只在可信设备和自己控制的网页上输入。此 Token 可修改整个指定仓库的内容，而非仅 links.json；建议限制权限和期限。公开主页不适合存放私人链接、患者数据、密钥或含访问凭证的 URL；删除这些内容后历史 commit 仍可能保留。若需要私密收藏或更高级登录，考虑独立数据仓库及后端。

## 文件

- index.html：界面及 CSP
- style.css：响应式布局、主题
- app.js：安全渲染、搜索、GitHub API、JSON 校验与冲突处理
- links.json：收藏数据（初始含 8 个公开网站示例，可编辑）
- .nojekyll：作为普通静态文件部署

JSON 使用 version: 1，categories 数组和 links 数组；每个网址有 id、name、url、category、pinned、note。仅接受 HTTP(S) 网址，不允许 URL 自带用户名密码。所有用户文本采用 textContent 渲染。无第三方脚本、字体或图片请求；仅主题偏好保存于 localStorage。

参考：https://docs.github.com/en/rest/repos/contents#create-or-update-file-contents
