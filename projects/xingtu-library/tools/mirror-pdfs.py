#!/usr/bin/env python3
"""
星图资料库 · 可选的 PDF 全量镜像
------------------------------------------------------------------
数据层与题图已由 tools/build.mjs 落地，真题卷 / 评分方案 / 电子宝典的 PDF
仍指向源站 CDN（内容寻址 URL，平台标注为开源免费下载）。
需要完全离线时跑这个脚本，把 PDF 拉到 pdf/ 下，然后执行 --rewrite 把
data/ 与 books/ 里的直链改成本地相对路径。

用法：
    python tools/mirror-pdfs.py                # 只下宝典全册（27 个，约 200 MB）
    python tools/mirror-pdfs.py --units        # 连宝典分单元 PDF 一起下（约 +200 MB）
    python tools/mirror-pdfs.py --papers       # 连 881 张真题卷的 QP/MS 一起下（体量大）
    python tools/mirror-pdfs.py --rewrite      # 下完后把链接改写为本地路径
    python tools/mirror-pdfs.py --dry-run      # 只列清单与总字节数

脚本按目标文件是否存在断点续跑；单个失败不影响其余，最后汇总。
"""
from __future__ import annotations
import argparse
import json
import os
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

PROJ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(PROJ, 'data')
# 独立于 assets/：assets/ 会随部署产物同步重建，放里面会被误删
PDFDIR = os.path.join(PROJ, 'pdf')
UA = 'Mozilla/5.0 (lawrence-mirror)'


def book_urls(units: bool) -> list[str]:
    f = os.path.join(DATA, 'booksets.js')
    m = json.loads(re.sub(r'^window\.XTL=window\.XTL\|\|{};XTL\["booksets"\]=|\;$', '',
                          open(f, encoding='utf-8').read(), count=1).strip().rstrip(';'))
    out = []
    for b in m:
        if b.get('allPdf'):
            out.append(b['allPdf'])
        if units:
            out += [u['pdf'] for u in b['units'] if u.get('pdf')]
    return out


def paper_urls() -> list[str]:
    f = os.path.join(DATA, 'papers.js')
    raw = open(f, encoding='utf-8').read()
    m = json.loads(raw[raw.index('=[') + 1:].rstrip().rstrip(';'))
    out = []
    for p in m:
        out += [x for x in (p.get('pdf'), p.get('msPdf')) if x]
    return out


def local(u: str) -> str:
    """.../xingtu/papers/EDX/P1/26_06_QP_P1.pdf -> assets/pdf/papers/EDX/P1/26_06_QP_P1.pdf"""
    tail = u.split('/xingtu/', 1)[1] if '/xingtu/' in u else u.split('/')[-1]
    return os.path.join(PDFDIR, *tail.split('/'))


def fetch(u: str) -> tuple[str, int, str]:
    dst = local(u)
    if os.path.exists(dst) and os.path.getsize(dst) > 1024:
        return (u, os.path.getsize(dst), 'skip')
    for a in range(3):
        try:
            req = urllib.request.Request(u, headers={'User-Agent': UA})
            data = urllib.request.urlopen(req, timeout=120).read()
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            tmp = dst + '.part'
            with open(tmp, 'wb') as fh:
                fh.write(data)
            os.replace(tmp, dst)
            return (u, len(data), 'ok')
        except Exception as e:
            err = str(e)
            time.sleep(2 + a * 3)
    return (u, 0, 'fail: ' + err)


def rewrite() -> None:
    """
    把 PDF 直链改写为本地路径。相对基准要按「谁来解析这个链接」定：
      - data/*.js 的链接由站点根目录的 index.html 注入页面 → 相对项目根（pdf/…）
      - books/*.html 是独立文档（iframe 加载）→ 相对自身目录（../../pdf/…）
    """
    n = 0
    for root, _, files in os.walk(PROJ):
        parts = os.path.abspath(root).split(os.sep)
        if 'pdf' in parts or 'node_modules' in parts:
            continue
        for name in files:
            if name.endswith('.js'):
                base = PROJ                     # 由 index.html 消费
            elif name.endswith('.html'):
                base = root                     # 独立文档
            else:
                continue
            p = os.path.join(root, name)
            s = open(p, encoding='utf-8', errors='ignore').read()

            def sub(m, base=base):
                return os.path.relpath(local(m.group(0)), base).replace('\\', '/')

            t = re.sub(r'https://assets\.aleveltoolbox\.com/xingtu/[^\s"\'<>]+\.pdf', sub, s)
            if t != s:
                open(p, 'w', encoding='utf-8').write(t)
                n += 1
    print(f'[mirror] 改写 {n} 个文件中的链接')


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument('--units', action='store_true', help='连宝典分单元 PDF 一起下')
    ap.add_argument('--papers', action='store_true', help='连真题卷 QP/MS 一起下')
    ap.add_argument('--rewrite', action='store_true', help='下完后把直链改写为本地路径')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('-j', '--jobs', type=int, default=4)
    a = ap.parse_args()

    urls = book_urls(a.units)
    if a.papers:
        urls += paper_urls()
    urls = list(dict.fromkeys(urls))
    if not urls:
        print('[mirror] 没有可镜像的 PDF（先跑 tools/build.mjs）')
        return 1
    print(f'[mirror] 目标 {len(urls)} 个 PDF')
    if a.dry_run:
        total = 0
        for u in urls[:400]:
            try:
                req = urllib.request.Request(u, headers={'User-Agent': UA, 'Range': 'bytes=0-0'})
                r = urllib.request.urlopen(req, timeout=20)
                cr = r.headers.get('Content-Range', '')
                total += int(cr.rsplit('/', 1)[-1]) if '/' in cr else 0
            except Exception:
                pass
        print(f'[mirror] 预估总大小约 {total / 1048576:.0f} MB（抽样 {min(len(urls),400)} 个）')
        return 0

    ok = skip = fail = 0
    bytes_ = 0
    with ThreadPoolExecutor(max_workers=a.jobs) as ex:
        for i, (u, sz, st) in enumerate(ex.map(fetch, urls), 1):
            if st == 'ok':
                ok += 1; bytes_ += sz
            elif st == 'skip':
                skip += 1
            else:
                fail += 1
                print(f'  ! {st} {u}', file=sys.stderr)
            if i % 25 == 0 or i == len(urls):
                print(f'[mirror] {i}/{len(urls)} ok={ok} skip={skip} fail={fail} 新增 {bytes_ / 1048576:.0f} MB')
    if a.rewrite:
        rewrite()
    print(f'[mirror] 完成 → {PDFDIR}')
    return 0 if fail == 0 else 2


if __name__ == '__main__':
    sys.exit(main())
