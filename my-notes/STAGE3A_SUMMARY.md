# 阶段 3-A 学习总结：多页工作台、简历优化闭环与防幻觉实战

> **定位**：把阶段 3-A 搭起来的「多页导航 + Zustand 跨页共享 + 简历优化 Agent + `changeType` 亲手实战」浓缩成一份 5 分钟可复盘的知识卡片（开发查清单、面试前翻这里，不靠脑子硬背）。

---

## 一、本阶段架构跃迁：体会「公共底座复用」的红利

阶段 2 花力气做的分层，在阶段 3-A 直接兑现——新增一整个「简历优化」功能，**底座一行未重写**，只插了 5 块业务积木：

```text
【100% 直接复用阶段 2 底座】
  ├── 上传与解析：/api/upload/resume + pdf-worker.cjs + mammoth
  ├── RAG 检索：vectorstore.ts（Chroma 余弦检索 + 超时降级）
  ├── 模型与容错：llm.config.ts（maxRetries: 1 + 超时 + 503/429 自动降级）
  ├── SSE 流式通道：sse.middleware.ts + 前端 useSSE<T>
  └── UI 积木：FileUpload + RagReferences + StreamOutput

【阶段 3-A 新增业务插槽】
  ├── shared：optimize.schema.ts（请求校验 + 逐段 Diff 清单 + changeType 分类 + ATS 关键词）
  ├── backend：optimize.prompt.ts + optimize.agent.ts + optimize.routes.ts (/api/optimize/stream)
  └── frontend：AppLayout（多页顶栏）+ useWorkspaceStore（Zustand）+ OptimizePage + OptimizeResultView
```

> **交互式活地图**：随时用浏览器双击打开 [architecture-flow.html](./architecture-flow.html)（离线可用），可缩放查看 3 层架构图并点击卡片看代码位置。

---

## 二、阶段 3-A 四大核心收获（记住大白话直觉即可）

### 1. AI 防幻觉：「契约 + Prompt + UI」三层联防
简历优化比点评更容易出现幻觉（AI 喜欢“好心”编造虚假业绩数字或捏造原句），我们用三层协同把风险关进笼子：
- **契约层**（`optimize.schema.ts`）：在 `.describe()` 直接规定——原简历缺失该模块统一填 `"[当前简历缺失此项]"`，缺少量化指标用 `"[待补充: 例如 XX%]"`。
- **Prompt 层**（`optimize.prompt.ts`）：明令禁止把 RAG 检索到的参考简历经历张冠李戴，严禁虚构数字。
- **UI 层**（`OptimizeResultView.tsx`）：用正则把 `[待补充:...]` 高亮渲染成**黄色提示块**，把 AI 的不确定性透明交给用户自己填空。

### 2. 架构取舍：固定线性流程不强行套 LangGraph
- 「点评」和「优化」都是笔直单行道（`RAG → Phase 1 流式 → Phase 2 结构化`），用原生 TS 异步函数最直白、接 SSE 回调最稳、调试最快；
- LangGraph `StateGraph` 更适合**条件分支、质检打回重写循环（Reflection）或人工审批暂停**。做到“按需演进、不过度设计”，本身就是很好的工程判断。

### 3. 前端从单页 Demo 进化为多页协作应用
- **顶层布局抽离**（`AppLayout.tsx`）：把导航栏和 `/api/health` 探活提到顶层，切页不闪烁、不重复探活；
- **Zustand 跨页共享**（`useWorkspaceStore.ts`）：类比“放到组件外面的全局 `useState`”，点评页传完 PDF 点一下「带此简历去逐段优化 →」，优化页直接读取同一份 `fileId` 和 JD；用选择器 `useWorkspaceStore((s) => s.model)` 避免无关重渲染；
- **多页通用 Hook 升级**（`useSSE.ts`）：
  1. 补上 `useEffect` 卸载清理 `abortRef.current?.abort()`——用户生成到一半切页，立即触发后端 `res.on('close')` 中止 Gemini 推理省 Token；
  2. 去掉写死给点评页的 `'评分卡'` 阶段判断，改成多页面通用的 Phase 2 加载态识别。

### 4. TypeScript 实战新收获（4 个高频技巧）
1. **`create<WorkspaceState>((set) => ...)`**：给 Zustand Store 贴上类型图纸，全站读写都有自动补全与拼写校验；
2. **索引访问类型 `OptimizeItem['changeType']` / `OptimizeItem['priority']`**：像 JS 取对象属性一样直接从共享类型抽出联合类型，Schema 改了前端同步变；
3. **`Record<OptimizeItem['changeType'], ...>` 类型保护**：以后新增第 5 种改写类型时，TS 会在配色字典处立刻标红提醒补全，绝不漏配；
4. **前端防御式渲染**：哪怕 TS 类型标了必填，消费接口字典映射时仍写 `{changeTypeStyle && (<span ... />)}`，防热更新旧 state 或灰度发布不同步导致整页白屏。

---

## 三、亲手实战复盘：`changeType` 全栈贯穿 + 真实排障

- **完成内容**：你独立完成了 `changeType`（`quantify` / `keyword` / `rewrite` / `add_section`）从 `shared` Schema → 后端 Prompt → 前端卡片彩色徽章的全栈改造，亲手验证了 **`optimize.agent.ts` 和 `optimize.routes.ts` 一行不改即可自动生效**。
- **真实踩坑（已记入 [PITFALLS.md](./PITFALLS.md) #11 & #12）**：
  1. 改完前端触发 Vite HMR 热更新，页面白屏报 `Cannot read properties of undefined (reading 'badge')` → 根因是内存里还留着改代码前无 `changeType` 的旧结果 → 加上 `{changeTypeStyle && (...)}` 防御渲染 + 重启后端彻底解决；
  2. 提交公开仓库前检查 `git status` 发现 `data/test-resume.pdf` 未被 `data/uploads/` 忽略 → 及时将 `.gitignore` 收紧为忽略整个 `data/` 保护个人隐私。

---

## 四、4 道面试 / 复盘快问快答（用大白话讲清思路即可，不用死背）

1. **简历优化怎么防止大模型瞎编数据和捏造原句？**
   - 答：用「Schema + Prompt + UI」三层防线：Prompt 和 Schema 约定不许造假，缺指标统一输出 `[待补充: 例如 XX%]`、缺模块统一写 `[当前简历缺失此项]`，前端再用黄色高亮块醒目标出来提醒用户自己填空。
2. **多页应用里，用户在 AI 生成一半时突然切去别的页面怎么办？**
   - 答：在 `useSSE` 的 `useEffect` 清理函数里调 `AbortController.abort()` 断开连接，后端 Express 通过 `res.on('close')` 感知断连，立刻中止正在跑的 Gemini 流式请求，不报错也不白烧 Token。
3. **为什么点评页上传完简历，跳到优化页不用重新上传？**
   - 答：用轻量 Zustand Store（`useWorkspaceStore`）共享 `fileId`、粘贴文本、JD 和选中模型，两页直接读写同一份工作区状态，同时用选择器订阅减少不必要的组件重渲染。
4. **为什么你们没有一开始就把所有 Agent 都写成 LangGraph `StateGraph`？**
   - 答：点评和优化都是固定的三步线性流水线，原生 TS 异步函数接 SSE 回调最清晰、排错成本最低；LangGraph 的优势在有条件分支、自我反思循环或人工介入的场景，按需演进避免过度设计。

---

## 五、下阶段衔接（阶段 3-B：简历生成 `Generate`）

> **准备开工时的推荐开场白**：  
> “继续推进 **阶段 3-B（简历生成）**：先按「定边界与契约 4 问」敲定 `resume.schema.ts`、`generate.schema.ts`、导出方式（浏览器 A4 打印 PDF + 复制 Markdown）以及与点评/优化页的打通方式，确认后再按 `shared → backend → frontend` 实现。”
