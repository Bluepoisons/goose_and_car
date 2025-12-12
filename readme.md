# README

最近诺米对电瓶车攻击性较高，为了锻炼各位电瓶车车主对诺米的反应力，特制作此游戏，望严肃游玩。

## 游玩说明

1. 点击“开始游戏”按钮，控制电瓶车躲避大鹅。
2. 按下空格键可以跳跃，避免碰撞。
3. 游戏结束后点击“再来一次”按钮重新开始。
4. 每局开始前输入用户名；也可以点击“随机”自动生成用户名。

## 项目结构

- 前端：`frontend/`（静态页面游戏）
- 后端：`backend/`（Node.js + SQLite（WASM，无需本机编译），实时存储游玩数据）

## 运行方式

### 1) 启动后端（数据库 + API）

在 `backend/` 目录执行：

```bash
npm install
npm start
```

默认监听：`http://localhost:3001`

### 2) 启动前端（本地静态服务器）

建议不要直接双击打开 HTML（`file://` 方式可能导致 `fetch` 被浏览器限制）。

在 `frontend/` 目录执行（二选一）：

```bash
# 方式 A：如果你有 Python
python -m http.server 3000
```

或

```bash
# 方式 B：如果你有 Node
npx http-server -p 3000
```

然后访问：`http://localhost:3000`

## 数据存储说明（实时）

- 前端在游戏开始时创建一条 `session`
- 游戏进行中会按分数变化上报（约 0.5s 检查一次，分数变更才写库）
- 游戏结束时写入最终分数与时长

后端数据库文件：`backend/data/game.db`（SQLite）

### 后端接口

- `POST /api/sessions/start` 创建一局游戏
- `POST /api/sessions/:id/update` 实时上报 `{ score, elapsedMs }`
- `POST /api/sessions/:id/end` 结束上报 `{ finalScore, durationMs }`
- `GET /api/leaderboard?limit=10` 查看排行榜
