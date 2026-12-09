#!/usr/bin/env python3
"""90 s silent captioned WebM: "From download to first reply".
Terminal text comes from the recorded fixture run (probe10, 2026-12-09) and ARA main;
long lines are wrapped, some lines omitted, the env -i/timeout wrapper not shown:
real Antigravity CLI agy 1.5.27 (Linux x64, sha512-verified) -> ARA main
(--enterprise-gateway) -> local fake OpenAI-style provider. Key redacted.
No network. Dashboard scene is the static sample-data preview."""
from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import math, subprocess, sys

ROOT = Path(__file__).resolve().parent
import os
FFMPEG = os.environ.get('FFMPEG', 'ffmpeg')  # any ffmpeg build with libvpx-vp9
OUT = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'ara-first-reply-90s.webm'
POSTER = OUT.with_suffix('.png')
SCREEN = Path(os.environ.get('ARA_DEMO_SCREENSHOT', ROOT / 'launch-demo-reference.png'))  # static sample-data dashboard screenshot
W, H, FPS = 1280, 720, 12
FONT = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
MONO = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
def F(sz, b=False): return ImageFont.truetype(BOLD if b else FONT, sz)
def M(sz): return ImageFont.truetype(MONO, sz)

TEAL, INK, MUTED, WARN, RED = (99, 229, 218), (236, 248, 247), (160, 194, 199), (246, 199, 110), (255, 128, 128)

# (seconds, kicker, title, persian caption, footnote, kind, terminal lines)
# Terminal lines: ('$', cmd) typed; ('>', out) printed; ('!', highlighted out)
SCENES = [
    (8, 'ARA GATEWAY', 'From download\nto first reply.', 'از دانلود تا اولین پاسخ — در ۹۰ ثانیه',
     'Recorded fixture run: real agy 1.5.27 CLI + ARA main + local fake provider.', 'title', []),
    (14, '01 / GET IT', 'Build from\nsource.', 'دریافت سورس و ساخت؛ نسخهٔ ZIP ویندوز جداست',
     'macOS/Linux CLI is experimental. Output below is verbatim from ARA main.', 'term', [
         ('$', 'git clone https://github.com/parham7991/ara-antigravity-gateway'),
         ('$', 'cd ara-antigravity-gateway && npm ci && npm run build'),
         ('>', '# npm and tsc output not shown'),
         ('$', 'node bin/ara.js --version'),
         ('!', 'ARA Gateway v3.7.0 - bring your own models to Google Antigravity'),
         ('>', '# main source (package version 3.7.0), not the published v3.7.0 ZIP'),
     ]),
    (14, '02 / ADD A MODEL', 'Add your\nprovider.', 'در داشبورد محلی مدل را اضافه، تست و ذخیره کنید',
     'Static preview with sample data. A real provider test can incur charges.', 'dashboard', []),
    (14, '03 / CONFIGURE', 'Generate the\nclient config.', 'ساخت admin_settings.json و gateway.env برای Antigravity',
     'From the run log (long lines wrapped, some omitted). Admin file holds no key.', 'term', [
         ('$', 'node bin/ara.js enterprise-config --out ent-config10 --port 50999'),
         ('>', 'Wrote admin_settings.json, gateway.env, gateway.cmd, IMPORT-MODELS.md (1 model(s)).'),
         ('>', 'gateway.env contains your local unified key: keep it private (owner-only'),
         ('>', 'permissions where supported).'),
         ('>', 'Start the gateway with: ara start --enterprise-gateway'),
         ('$', 'ls -l ent-config10'),
         ('>', '-rw-r--r-- 1 root root  307 Dec  9 10:03 admin_settings.json'),
         ('>', '-rw------- 1 root root  363 Dec  9 10:03 gateway.env'),
     ]),
    (14, '04 / START', 'Start in\nEnterprise mode.', 'گیت‌وی بدون کلید درست پاسخ نمی‌دهد و به گوگل برنمی‌گردد',
     'From the gateway log (wrapped, pid omitted). Gemini routes need the unified key.', 'term', [
         ('$', 'node bin/ara.js start --enterprise-gateway --port 50999'),
         ('>', '2026-12-09T10:03:58.304Z INFO  [Gateway] ara-gateway v3.7.0 starting'),
         ('>', '2026-12-09T10:03:58.313Z INFO  [Proxy] Server listening on'),
         ('>', '                                 http://127.0.0.1:50999'),
         ('!', '2026-12-09T10:03:58.314Z INFO  [Gateway] Ready: http://127.0.0.1:50999/dashboard'),
     ]),
    (16, '05 / FIRST REPLY', 'Ask through\nAntigravity.', 'اولین پاسخ از مدل خودتان، از داخل CLI آنتی‌گرویتی',
     'Fake local provider. env -i / timeout wrapper of the probe script not shown.', 'reply', [
         ('$', 'source ent-config10/gateway.env'),
         ('$', "antigravity --print 'hello fixture' --model smoke --print-timeout 20s"),
         ('!', 'fixture-pong'),
         ('>', 'rc=0'),
         ('>', '[gateway log]  INFO  [Proxy] Routing models/smoke to openai (isStream: true)'),
         ('>', '[gateway log]  INFO  [Proxy] smoke answered via upstream model "unknown"'),
         ('>', '               (first token 18 ms, total 19 ms)'),
         ('>', '[provider saw] Bearer fake-provider   # the gateway key is not forwarded'),
     ]),
    (10, '06 / LIMITS', 'Know what\nwas tested.', 'کلید اشتباه = 401؛ اپ/IDE، ویندوز و مک هنوز تست نشده‌اند',
     'Not tested here: Antigravity app/IDE, Windows, macOS, real providers.', 'limits', [
         ('$', "export AGY_LLM_GATEWAY_API_KEY=wrong-key; antigravity --print 'hello fixture' ..."),
         ('!', 'error: Invalid or missing ARA gateway API key.'),
         ('>', 'rc=3'),
     ]),
]
assert sum(s[0] for s in SCENES) == 90

base = Image.new('RGB', (W, H)); pix = base.load()
for y in range(H):
    for x in range(W):
        v = math.exp(-(((x - 990) / 630) ** 2 + ((y - 170) / 460) ** 2) * 1.7)
        pix[x, y] = (int(7 + 10 * v), int(20 + 32 * v), int(30 + 39 * v))

def frame_bg(kicker, title, fa, foot):
    im = base.copy(); d = ImageDraw.Draw(im)
    d.text((70, 43), 'ARA', font=F(23, True), fill=TEAL)
    d.text((135, 49), 'ANTIGRAVITY GATEWAY', font=F(12, True), fill=(179, 209, 212))
    d.rounded_rectangle((955, 40, 1210, 72), 16, fill=(25, 54, 59), outline=(53, 101, 103))
    d.text((978, 48), 'RECORDED FIXTURE RUN', font=F(11, True), fill=(132, 222, 211))
    d.text((72, 120), kicker, font=F(15, True), fill=TEAL)
    d.text((69, 155), title, font=F(40, True), fill=INK, spacing=6)
    d.rectangle((0, 590, W, 720), fill=(6, 18, 26))
    d.text((W - 72, 604), fa, font=F(24), fill=(229, 241, 240), anchor='ra', direction='rtl', language='fa')
    d.text((72, 648), foot, font=F(14), fill=WARN)
    return im, d

def terminal(d, lines, progress, box=(60, 280, 1220, 570), size=17):
    x0, y0, x1, y1 = box
    d.rounded_rectangle(box, 14, fill=(9, 24, 32), outline=(52, 96, 102), width=2)
    for i, c in enumerate([(255, 95, 86), (255, 189, 46), (39, 201, 63)]):
        d.ellipse((x0 + 18 + i * 22, y0 + 14, x0 + 30 + i * 22, y0 + 26), fill=c)
    d.text((x0 + 92, y0 + 11), 'bash  -  loopback-only network namespace', font=F(12), fill=MUTED)
    total = sum(max(len(t), 8) for _, t in lines) or 1
    budget = progress * total * 1.15
    y = y0 + 44
    for kind, t in lines:
        cost = max(len(t), 8)
        if budget <= 0: break
        shown = t if kind != '$' else t[:int(min(len(t), budget))]
        if kind == '$':
            d.text((x0 + 22, y), '$', font=M(size), fill=TEAL)
            d.text((x0 + 44, y), shown, font=M(size), fill=INK)
            if budget < cost: d.rectangle((x0 + 44 + d.textlength(shown, font=M(size)) + 2, y + 2, x0 + 44 + d.textlength(shown, font=M(size)) + 11, y + size + 2), fill=TEAL)
        else:
            d.text((x0 + 22, y), shown, font=M(size if kind == '>' else size + 3), fill=(TEAL if 'pong' in t else (RED if '401' in t else WARN)) if kind == '!' else MUTED)
        budget -= cost
        y += size + (14 if kind == '!' else 9)

def render(idx, p):
    secs, kicker, title, fa, foot, kind, lines = SCENES[idx]
    im, d = frame_bg(kicker, title, fa, foot)
    if kind == 'title':
        for r in [180, 140, 100, 60]:
            d.ellipse((960 - r, 300 - r, 960 + r, 300 + r), outline=(25 + r // 10, 91 + r // 6, 95 + r // 6), width=2)
        d.polygon([(960, 187), (869, 380), (914, 380), (960, 279), (1006, 380), (1051, 380)], fill=(87, 219, 209))
        steps = ['DOWNLOAD', 'ADD MODEL', 'CONFIGURE', 'START', 'FIRST REPLY']
        for i, s in enumerate(steps):
            on = p * 5 > i
            d.rounded_rectangle((72 + i * 150, 300, 212 + i * 150, 340), 10, fill=(18, 54, 62) if on else (12, 32, 40), outline=(72, 134, 135))
            d.text((142 + i * 150, 320), s, font=F(12, True), fill=INK if on else MUTED, anchor='mm')
        d.text((72, 380), 'Independent project. Not a Google product.', font=F(15), fill=MUTED)
    elif kind == 'dashboard':
        pic = Image.open(SCREEN).convert('RGB'); pic.thumbnail((700, 380)); x, y = 520, 150
        d.rounded_rectangle((x - 5, y - 5, x + pic.width + 5, y + pic.height + 5), 9, fill=(33, 66, 74), outline=(87, 142, 145), width=2)
        im.paste(pic, (x, y)); d = ImageDraw.Draw(im)
        d.text((x, y + pic.height + 14), 'STATIC DEMO  -  SAMPLE DATA  -  NO LIVE CONNECTION', font=F(13, True), fill=WARN)
        for i, s in enumerate(['1  Provider + endpoint', '2  Model ID', '3  Test, then save']):
            if p * 3.2 > i: d.text((72, 300 + i * 42), s, font=F(19, True), fill=INK)
    else:
        terminal(d, lines, min(1.0, p * 1.25))
    # progress bar + clock
    return im, d

FRAMES = []
cmd = [FFMPEG, '-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', str(FPS), '-vcodec', 'mjpeg', '-i', 'pipe:0',
       '-an', '-c:v', 'libvpx-vp9', '-deadline', 'good', '-cpu-used', '5', '-b:v', '350k', '-pix_fmt', 'yuv420p', str(OUT)]
proc = subprocess.Popen(cmd, stdin=subprocess.PIPE)
frame = 0; total = 90 * FPS
from io import BytesIO
try:
    for idx, sc in enumerate(SCENES):
        n = sc[0] * FPS
        for local in range(n):
            im, d = render(idx, local / max(1, n - 1))
            x = 72 + round(1136 * frame / (total - 1))
            d.rounded_rectangle((72, 700, 1208, 704), 2, fill=(29, 58, 64)); d.rounded_rectangle((72, 700, x, 704), 2, fill=(93, 220, 207))
            d.text((72, 676), 'ARA  /  FROM DOWNLOAD TO FIRST REPLY  /  SILENT', font=F(11, True), fill=(126, 162, 166))
            d.text((1208, 676), f'{frame // FPS:02d} / 90', font=F(11, True), fill=(126, 162, 166), anchor='ra')
            if idx == 5 and local == int(n * 0.9): im.save(POSTER)
            buf = BytesIO(); im.save(buf, 'JPEG', quality=92); proc.stdin.write(buf.getvalue()); frame += 1
finally:
    proc.stdin.close(); rc = proc.wait()
print('frames', frame, 'rc', rc, OUT)
