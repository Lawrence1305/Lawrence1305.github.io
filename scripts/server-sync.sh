#!/usr/bin/env bash
# server-sync.sh — 在阿里云 ECS（中国出口）上跑的考试数据同步 + 站点重建 + 部署
#
# 为什么在服务器上跑而不是在 GitHub Actions 上：
#   britishcouncil.cn 的报名指南页与 PDF 从中国住宅网络、本机深圳 ECS、以及一个
#   美国数据中心抓取服务都能正常取到，唯独 GitHub hosted runner 取不到
#   （自 2026-08-05 起连续 117 天全部考局回退旧数据，而脚本仍然 exit 0，
#    所以每次运行都显示 success，没人发现）。
#
# 首次准备（在服务器上执行一次）：
#   1) 把只对 Lawrence1305.github.io 有 contents:write 权限的 fine-grained PAT 写入
#        echo -n '<PAT>' > /root/.github-sync-token && chmod 600 /root/.github-sync-token
#   2) python3 -m venv /opt/exam-sync/.venv && /opt/exam-sync/.venv/bin/pip install -r scripts/requirements.txt
#   3) 安装本脚本到 /usr/local/bin/exam-sync-cron.sh，crontab 添加（每天 08:00）：
#        0 8 * * * /usr/local/bin/exam-sync-cron.sh >> /var/log/exam-sync.log 2>&1
#
# 安全约束（踩过的坑，勿改）：
#   - Caddy 以 bind-mount 挂载 DIST_DIR，**只能就地覆盖，绝不能删除该目录**：
#     目录 inode 一旦消失，容器仍指向已删除的 inode，必须重启容器才能恢复。
#   - find 的 -delete 是「动作」，会先于其后的谓词执行；只在纯删除语句里用 -delete，
#     绝不写成 `find $D -depth -delete -path ...`。
#   - 复刻资料库的数据不在 git 里，部署时从 MIRROR_DIR 注入，缺了就明确告警而不是静默出个空壳。

set -uo pipefail

REPO="${EXAM_SYNC_REPO:-/opt/exam-sync/repo}"
REMOTE="${EXAM_SYNC_REMOTE:-https://github.com/Lawrence1305/Lawrence1305.github.io.git}"
BRANCH="${EXAM_SYNC_BRANCH:-main}"
TOKEN_FILE="${EXAM_SYNC_TOKEN_FILE:-/root/.github-sync-token}"
VENV_PY="${EXAM_SYNC_VENV:-/opt/exam-sync/.venv/bin/python}"
DIST_DIR="${EXAM_SYNC_DIST:-/mnt/website/Lawrence1305.github.io/dist}"
# 资料库生成物（data/ books/ q/ drills/）的本地镜像，不进 git，部署时注入
MIRROR_DIR="${EXAM_SYNC_XINGTU_MIRROR:-/mnt/website/xingtu-data}"
STAGE_DIR="$REPO/dist"
LOG_PREFIX() { date '+%Y-%m-%d %H:%M:%S %Z'; }

echo "===== exam-sync $(LOG_PREFIX) ====="

fail() { echo "FAIL: $*" >&2; exit 1; }

# ---------------------------------------------------------------- 1. 取代码
if [ ! -d "$REPO/.git" ]; then
  mkdir -p "$(dirname "$REPO")" || fail "cannot create $(dirname "$REPO")"
  git clone --branch "$BRANCH" "$REMOTE" "$REPO" >/dev/null 2>&1 || fail "clone failed"
fi
cd "$REPO" || fail "cd $REPO"
git fetch origin "$BRANCH" > /tmp/exam-sync-fetch.out 2>&1
FETCH_RC=$?
tail -1 /tmp/exam-sync-fetch.out
[ "$FETCH_RC" -eq 0 ] || fail "git fetch failed (rc=$FETCH_RC)"
git reset --hard "origin/$BRANCH" >/dev/null || fail "reset failed"
echo "repo at $(git rev-parse --short HEAD)"

# ---------------------------------------------------------------- 2. 同步数据
if [ ! -x "$VENV_PY" ]; then
  echo "WARN: venv missing at $VENV_PY; creating it"
  python3 -m venv "$(dirname "$VENV_PY")" || fail "venv create failed"
  "$VENV_PY" -m pip install -q -r scripts/requirements.txt || fail "pip install failed"
fi
"$VENV_PY" scripts/sync_exams.py
SYNC_RC=$?
echo "sync rc=$SYNC_RC"
[ "$SYNC_RC" -eq 0 ] || fail "sync_exams.py exited $SYNC_RC"

# 关键：任何考局回退旧数据都必须让这次运行显式失败，不再静默 success
STALE=$("$VENV_PY" - <<'PY'
import json
m = json.load(open("src/data/meta.json", encoding="utf-8"))
print(",".join(k for k, v in m.get("stale", {}).items() if v))
PY
)
ROWS=$("$VENV_PY" -c "import json;print(len(json.load(open('src/data/exams.json',encoding='utf-8'))))" 2>/dev/null || echo "?")
LASTDATE=$("$VENV_PY" -c "import json;d=json.load(open('src/data/exams.json',encoding='utf-8'));print(max(r['date'] for r in d))" 2>/dev/null || echo "?")
echo "rows=$ROWS last_date=$LASTDATE stale=${STALE:-none}"
if [ -n "${STALE:-}" ]; then
  echo "WARN: board(s) fell back to cached data: $STALE" >&2
  # 不提交只有 generatedAt 变化的空提交，但让 cron 以非 0 退出，便于监控发现
  git checkout -- src/data 2>/dev/null
  fail "stale data: $STALE"
fi

# ---------------------------------------------------------------- 3. 提交并推送
git checkout -- package-lock.json 2>/dev/null || true
# sync_exams.py 每次都重写 generatedAt，直接 diff 永远不为空 —— 这正是历史上一堆
# "1 file changed, 1 insertion" 空提交、以及每次都要重建 Pages 的来源。
# 只有当行数据或考季真的变了才提交推送（所以判断在 git add 之前做）。
CHANGED=$("$VENV_PY" - <<'PY'
import json, subprocess
def committed(path):
    r = subprocess.run(["git", "show", f"HEAD:{path}"], capture_output=True)
    return json.loads(r.stdout.decode("utf-8")) if r.returncode == 0 else None
rows_now = json.load(open("src/data/exams.json", encoding="utf-8"))
meta_now = json.load(open("src/data/meta.json", encoding="utf-8"))
rows_old = committed("src/data/exams.json")
meta_old = committed("src/data/meta.json")
if rows_old is None or meta_old is None:
    print("yes"); raise SystemExit
stripped = lambda m: {k: v for k, v in m.items() if k != "generatedAt"}
print("no" if rows_now == rows_old and stripped(meta_now) == stripped(meta_old) else "yes")
PY
)
echo "substantive_data_change=$CHANGED"
if [ "$CHANGED" != "yes" ]; then
  git checkout -- src/data/exams.json src/data/meta.json 2>/dev/null || true
  echo "no substantive data changes, skip commit and push"
else
  git add src/data/exams.json src/data/meta.json
  git -c user.name="exam-sync-cron" -c user.email="bot@ylawrence.top" \
      commit -m "chore: update exam timetable data" >/dev/null || fail "commit failed"
  if [ -s "$TOKEN_FILE" ]; then
    TOKEN=$(tr -d '\r\n' < "$TOKEN_FILE")
    HOST=${REMOTE#*://}
    PUSH_URL="${REMOTE%%://*}://x-access-token:${TOKEN}@${HOST}"
    # 注意: 管道后取到的是 tail 的退出码，会把失败当成功；必须先接住输出再判 rc
    PUSH_OUT=$(git push "$PUSH_URL" "HEAD:$BRANCH" 2>&1); PUSH_RC=$?
    # 日志是明文落盘的，任何含凭据的 URL/token 先打码
    PUSH_OUT=$(printf '%s' "$PUSH_OUT" | sed -E 's#(://[^/@[:space:]]*:)[^@/[:space:]]*@#\1***@#g; s#gh[pus]_[A-Za-z0-9]{20,}#***TOKEN***#g')
    printf '%s\n' "$PUSH_OUT" | tail -3
    if [ "$PUSH_RC" -eq 0 ]; then
      echo "pushed to GitHub (Pages deploy will rebuild)"
    else
      echo "WARN: push failed (rc=$PUSH_RC)" >&2
      NO_PUSH=1
    fi
    unset TOKEN PUSH_URL PUSH_OUT
  else
    echo "WARN: $TOKEN_FILE missing — data committed locally but NOT pushed" >&2
    NO_PUSH=1
  fi
fi

# ---------------------------------------------------------------- 4. 构建站点
BUILD_LOG="${EXAM_SYNC_BUILD_LOG:-/var/log/exam-sync-build.log}"
if command -v npm >/dev/null 2>&1; then
  # 依赖与构建输出必须留档：早先把输出丢进 /dev/null，构建失败也无从查起
  {
    echo "----- npm ci $(LOG_PREFIX) -----"
    npm ci --no-audit --no-fund 2>&1 | tail -20
  } >"$BUILD_LOG" 2>&1
  CI_RC=$?
  # 上一轮就是栽在「npm ci 返回 0 但装出残缺树」，所以装完先抽查关键文件
  if [ ! -f node_modules/yargs-parser/build/index.cjs ] || [ ! -d node_modules/astro ]; then
    echo "FAIL: node_modules looks incomplete after npm ci (rc=$CI_RC); see $BUILD_LOG" >&2
    rm -rf node_modules
    npm ci --no-audit --no-fund >>"$BUILD_LOG" 2>&1
    if [ ! -f node_modules/yargs-parser/build/index.cjs ]; then
      echo "FAIL: still incomplete; leaving the live site untouched" >&2
      exit 3
    fi
    echo "reinstalled node_modules OK"
  fi
  {
    echo "----- build $(LOG_PREFIX) -----"
    NODE_OPTIONS="--max-old-space-size=768" npm run build 2>&1 | tail -40
  } >>"$BUILD_LOG" 2>&1
  BUILD_RC=$?
  echo "build rc=$BUILD_RC (日志: $BUILD_LOG)"
  if grep -qiE 'ERR_MODULE_NOT_FOUND|Cannot find package|npm ERR!' "$BUILD_LOG"; then
    echo "WARN: build log contains module/npm errors:" >&2
    grep -iE 'ERR_MODULE_NOT_FOUND|Cannot find package|npm ERR!' "$BUILD_LOG" | head -3 >&2
  fi
  if [ "$BUILD_RC" -eq 0 ] && [ -f "$STAGE_DIR/index.html" ]; then
    # 注入资料库生成物（不在 git 里）
    if [ -d "$MIRROR_DIR" ]; then
      for d in data books q drills; do
        [ -d "$MIRROR_DIR/$d" ] && cp -a "$MIRROR_DIR/$d" "$STAGE_DIR/projects/xingtu-library/" 2>/dev/null
      done
      echo "xingtu mirror injected: $(find "$STAGE_DIR/projects/xingtu-library" -type f | wc -l) files"
    else
      echo "WARN: $MIRROR_DIR missing — deployed library will show the no-data notice" >&2
    fi
    N=$(find "$STAGE_DIR" -type f | wc -l)
    if [ "$N" -lt 100 ]; then
      fail "staged build looks incomplete ($N files); refusing to deploy"
    fi
    # 就地覆盖，绝不删除 DIST_DIR 本身（bind-mount 依赖其 inode）
    if [ -d "$DIST_DIR" ]; then
      cp -a "$STAGE_DIR/." "$DIST_DIR/"
      python3 - "$STAGE_DIR" "$DIST_DIR" <<'PY'
import os, sys
src, dst = sys.argv[1], sys.argv[2]
def rel(root):
    out = set()
    for r, _, fs in os.walk(root):
        for f in fs:
            out.add(os.path.relpath(os.path.join(r, f), root))
    return out
new, cur = rel(src), rel(dst)
removed = 0
for p in sorted(cur - new):
    fp = os.path.join(dst, p)
    if os.path.isfile(fp) or os.path.islink(fp):
        os.remove(fp); removed += 1
for r, dirs, fs in os.walk(dst, topdown=False):
    if r != dst:
        try:
            if not os.listdir(r): os.rmdir(r)
        except OSError:
            pass
print(f"pruned {removed} stale files; dist now {len(rel(dst))} files")
PY
      echo "deployed in place to $DIST_DIR"
    # 把资料库生成物也放进挂载仓库的工作区（gitignore 区，pull 不会动它们）：
    # 曾经有人直接在挂载仓库里 npm run build 发布别的 app，产出没有 data/ 的 dist
    # 覆盖了 cron 的完整产物，资料库整站「载入失败」。工作区有数据后，任何路径
    # 的 build 都会经 copy-projects 带上它，两条部署路径收敛为同一结果。
    # dist 直接位于挂载仓库根（<repo>/dist），只上溯一层；曾误写两层导致
    # 条件恒假、回写从未执行。
    LIVE_REPO=$(dirname "$DIST_DIR")
    if [ -d "$LIVE_REPO/projects/xingtu-library" ] && [ -d "$MIRROR_DIR" ]; then
      for d in data books q drills; do
        [ -d "$MIRROR_DIR/$d" ] && cp -a "$MIRROR_DIR/$d" "$LIVE_REPO/projects/xingtu-library/" 2>/dev/null
      done
      echo "mirror also synced into $LIVE_REPO worktree"
    fi
    else
      echo "WARN: $DIST_DIR absent (bind-mount would be stale); recreating requires a caddy restart" >&2
      mkdir -p "$DIST_DIR" && cp -a "$STAGE_DIR/." "$DIST_DIR/"
      docker restart caddy >/dev/null 2>&1 && echo "caddy restarted" || echo "WARN: could not restart caddy" >&2
    fi
  else
    echo "WARN: build failed or produced no dist; live site left untouched" >&2
  fi
else
  echo "WARN: npm not available; skipped rebuild" >&2
fi

# ---------------------------------------------------------------- 5. 清缓存
find "$REPO/.cache" -type f -mtime +14 -delete 2>/dev/null || true
echo "===== exam-sync done $(LOG_PREFIX) ====="
[ -n "${NO_PUSH:-}" ] && exit 2
exit 0
