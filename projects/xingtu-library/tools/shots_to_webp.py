#!/usr/bin/env python3
"""
把 capture-shots.mjs 产出的 PNG 压成 WebP（并生成一张裁切过的 hero）。

Pillow 随 DSH 运行时提供；若用系统 Python，请先 pip install Pillow。

用法：
    python tools/shots_to_webp.py [imagesDir] [--keep-png]

默认目录：<repo>/public/images/projects/xingtu-library
输出：每张同名 .webp（长边 1280，q=80，method=6），并生成 hero.webp
      （取 01-overview 的顶部 16:9 区域，匹配 ProjectCard 的 h-44 横幅）
"""
import os
import sys

try:
    from PIL import Image, ImageOps
except ImportError:  # pragma: no cover
    sys.exit('需要 Pillow：pip install Pillow')

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT = os.path.abspath(os.path.join(HERE, '../../../public/images/projects/xingtu-library'))
D = os.path.abspath(sys.argv[1]) if len(sys.argv) > 1 and not sys.argv[1].startswith('--') else DEFAULT
KEEP = '--keep-png' in sys.argv
LONG_EDGE, QUALITY = 1280, 80

if not os.path.isdir(D):
    sys.exit(f'目录不存在：{D}')

total_in = total_out = 0
for name in sorted(os.listdir(D)):
    if not name.lower().endswith('.png'):
        continue
    p = os.path.join(D, name)
    im = Image.open(p).convert('RGB')
    total_in += os.path.getsize(p)
    if max(im.size) > LONG_EDGE:
        r = LONG_EDGE / max(im.size)
        im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    out = os.path.splitext(p)[0] + '.webp'
    im.save(out, 'WEBP', quality=QUALITY, method=6)
    total_out += os.path.getsize(out)
    if not KEEP:
        os.remove(p)
    print(f'  {os.path.basename(out):28} {os.path.getsize(out) / 1024:6.0f} KB')

# hero：16:9 横幅，匹配项目卡片的封面比例
src = os.path.join(D, '01-overview.webp')
if os.path.exists(src):
    im = Image.open(src)
    cw, ch = im.width, round(im.width * 9 / 16)
    im2 = ImageOps.fit(im, (cw, ch))
    hp = os.path.join(D, 'hero.webp')
    im2.save(hp, 'WEBP', quality=QUALITY + 4, method=6)
    total_out += os.path.getsize(hp)
    print(f'  hero.webp{"":18} {os.path.getsize(hp) / 1024:6.0f} KB  ({cw}x{ch})')

print(f'共 {total_in / 1048576:.1f} MB → {total_out / 1048576:.1f} MB')
