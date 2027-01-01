"""Draws before/after GIFs of the four bug fixes from traces recorded by
docs/gifs/record-fixes.tsx.

These are not screen captures. Each frame is drawn from the real game state
(positions, velocity, grounded flag, sprite state, score, health) that the real
SimpleGame scene produced in the test renderer, with boxes in place of sprites.

    python3 docs/gifs/render_gifs.py before.json after.json docs/gifs
"""
import json
import sys
from PIL import Image, ImageDraw, ImageFont

PANEL_W, PANEL_H = 420, 300
HEADER = 30
FONT_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'
MONO_PATH = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'


def font(size, mono=False):
    try:
        return ImageFont.truetype(MONO_PATH if mono else FONT_PATH, size)
    except OSError:
        return ImageFont.load_default()


F_TITLE, F_HUD, F_SMALL = font(15), font(12, True), font(11)

BG = (24, 28, 36)
PLATFORM = (120, 130, 150)
ENEMY = (230, 70, 70)
TRAIL = (110, 170, 255)
SPRITE_COLORS = {
    'idle': (235, 235, 235),
    'run': (170, 220, 255),
    'jump': (120, 230, 140),
    'fall': (255, 190, 90),
    'dash': (0, 230, 230),
}
GOOD, BAD, TEXT, MUTED = (110, 220, 120), (240, 90, 90), (235, 235, 235), (150, 160, 175)

SCENES = {
    'coyote': dict(
        title='1. Coyote time: jump just after running off a ledge',
        view=(-1.0, 12.0, -4.0, 5.5), step=1, delay=33, speed='half speed'),
    'grounded': dict(
        title='2. Standing still: grounded flag and sprite',
        view=(-4.0, 4.0, -0.6, 4.6), step=1, delay=60, speed='3.5x slower'),
    'dash': dict(
        title='3. Dash to the right with Right held',
        view=(-4.5, 5.5, -0.6, 3.6), step=1, delay=60, speed='3.5x slower'),
    'stomp': dict(
        title='4. Landing on an enemy at max fall speed',
        view=(-4.0, 4.0, -0.6, 13.2), step=1, delay=33, speed='half speed'),
}


class View:
    def __init__(self, bounds, ox, oy, w, h):
        self.x0, self.x1, self.y0, self.y1 = bounds
        self.ox, self.oy, self.w, self.h = ox, oy, w, h
        self.s = min(w / (self.x1 - self.x0), h / (self.y1 - self.y0))

    def pt(self, x, y):
        return (self.ox + (x - self.x0) * self.s, self.oy + self.h - (y - self.y0) * self.s)

    def rect(self, cx, cy, w, h):
        a = self.pt(cx - w / 2, cy + h / 2)
        b = self.pt(cx + w / 2, cy - h / 2)
        return [a, b]


def draw_panel(img, px, label, trace, i, scene_name, cfg):
    # Draw on a panel-sized canvas so nothing spills into the other panel.
    panel = Image.new('RGB', (PANEL_W, PANEL_H), BG)
    d = ImageDraw.Draw(panel)
    ox, top = 0, 0
    frames = trace['frames']
    f = frames[min(i, len(frames) - 1)]
    d.text((ox + 8, top + 6), label, font=F_TITLE, fill=TEXT)
    view = View(cfg['view'], ox + 6, top + 28, PANEL_W - 12, PANEL_H - 90)

    for p in trace['platforms']:
        d.rectangle(view.rect(p['x'], p['y'], p['w'], p['h']), fill=PLATFORM)

    if scene_name == 'dash':
        start = next(k for k, fr in enumerate(frames) if fr.get('note') == 'dash')
        sx = frames[start - 1]['player']['x']
        for xx, col, txt in ((sx, MUTED, 'start'), (sx + 3.75, GOOD, 'expected dash end (25 x 0.15s)')):
            a, b = view.pt(xx, 0.5), view.pt(xx, 3.3)
            d.line([a, b], fill=col, width=1)
            d.text((b[0] + 3, b[1]), txt, font=F_SMALL, fill=col)

    upto = frames[: min(i, len(frames) - 1) + 1]
    for fr in upto[-120:]:
        x, y = view.pt(fr['player']['x'], fr['player']['y'])
        d.point((x, y), fill=TRAIL)
        d.ellipse([x - 1, y - 1, x + 1, y + 1], fill=TRAIL)

    for e in f['enemies']:
        d.rectangle(view.rect(e['x'], e['y'], e['w'], e['h']), fill=ENEMY)

    color = SPRITE_COLORS.get(f['sprite'], TEXT)
    d.rectangle(view.rect(f['player']['x'], f['player']['y'], 1.0, 1.5), fill=color,
                outline=GOOD if f['grounded'] else BAD, width=2)

    hud_y = top + PANEL_H - 58
    vy, vx = f['player']['vy'], f['player']['vx']
    d.text((ox + 8, hud_y), f"vx {vx:6.2f}  vy {vy:6.2f}  sprite {f['sprite']}", font=F_HUD, fill=TEXT)
    gcol = GOOD if f['grounded'] else BAD
    d.text((ox + 8, hud_y + 16), f"grounded {str(f['grounded']).lower():5}", font=F_HUD, fill=gcol)
    d.text((ox + 150, hud_y + 16), f"score {f['score']:3}  health {f['health']}  jumps {f['jumps']}", font=F_HUD, fill=TEXT)
    keys = ' + '.join(k.replace('Arrow', '').replace('Left', '') if k == 'ShiftLeft' else k.replace('Arrow', '')
                      for k in f['keys']) or '-'
    keys = keys.replace('Shift', 'Shift')
    d.text((ox + 8, hud_y + 32), f"keys {keys}", font=F_HUD, fill=MUTED)

    # Outcome line for the moment that matters
    if scene_name in ('coyote', 'grounded'):
        j = next((fr for fr in upto if fr.get('note') == 'jump'), None)
        if j:
            ok = abs(j['player']['vy'] - 11.58) < 0.05
            msg = 'jump: full ground jump (12, +1)' if ok else 'jump: weaker double jump (11, +5)'
            d.text((ox + 190, hud_y + 32), msg, font=F_SMALL, fill=GOOD if ok else BAD)
    if scene_name == 'grounded':
        # timeline of the grounded flag, one tick per frame
        tl_y = top + 30
        for k, fr in enumerate(upto[-100:]):
            d.line([(ox + PANEL_W - 210 + k * 2, tl_y), (ox + PANEL_W - 210 + k * 2, tl_y + 10)],
                   fill=GOOD if fr['grounded'] else BAD)
        d.text((ox + PANEL_W - 210, tl_y + 12), 'grounded per frame', font=F_SMALL, fill=MUTED)
    if scene_name == 'dash':
        start = next(k for k, fr in enumerate(frames) if fr.get('note') == 'dash')
        if i >= start:
            sx = frames[start - 1]['player']['x']
            k = min(i, start + 8, len(frames) - 1)
            dist = frames[k]['player']['x'] - sx
            ok = dist >= 3.74 or i < start + 8
            d.text((ox + 190, hud_y + 32), f"dash distance {dist:4.2f}", font=F_SMALL,
                   fill=GOOD if dist >= 3.74 else (TEXT if i < start + 8 else BAD))
    if scene_name == 'stomp':
        if f['health'] < 3:
            d.text((ox + 190, hud_y + 32), 'hit: lost 1 health', font=F_SMALL, fill=BAD)
        elif not f['enemies']:
            d.text((ox + 190, hud_y + 32), 'stomp: enemy gone, +100', font=F_SMALL, fill=GOOD)
    if scene_name == 'coyote':
        j = next((k for k, fr in enumerate(upto) if fr.get('note') == 'jump'), None)
        if j is not None:
            peak = max(fr['player']['y'] for fr in upto[j:])
            a, b = view.pt(cfg['view'][0], peak), view.pt(cfg['view'][1], peak)
            d.line([a, b], fill=MUTED, width=1)
            d.text((a[0] + 4, a[1] - 14), f'jump peak: {peak:4.2f}', font=F_SMALL, fill=MUTED)

    img.paste(panel, (px, HEADER))


def render(scene_name, before, after, out_path):
    cfg = SCENES[scene_name]
    tb, ta = before[scene_name], after[scene_name]
    n = max(len(tb['frames']), len(ta['frames']))
    images = []
    hold = int(1500 / cfg['delay'])
    for i in list(range(0, n, cfg['step'])) + [n - 1] * hold:
        img = Image.new('RGB', (PANEL_W * 2 + 10, PANEL_H + HEADER), (12, 14, 18))
        d = ImageDraw.Draw(img)
        d.text((8, 7), cfg['title'], font=F_TITLE, fill=TEXT)
        d.text((PANEL_W * 2 + 10 - 250, 9), f"drawn from game state, {cfg['speed']}", font=F_SMALL, fill=MUTED)
        draw_panel(img, 0, 'Before (main)', tb, i, scene_name, cfg)
        draw_panel(img, PANEL_W + 10, 'After (this PR)', ta, i, scene_name, cfg)
        images.append(img.convert('P', palette=Image.ADAPTIVE, colors=32))
    images[0].save(out_path, save_all=True, append_images=images[1:], duration=cfg['delay'], loop=0, optimize=True)


def main():
    before = json.load(open(sys.argv[1]))
    after = json.load(open(sys.argv[2]))
    out_dir = sys.argv[3]
    for name in SCENES:
        render(name, before, after, f'{out_dir}/{name}.gif')
        print('wrote', f'{out_dir}/{name}.gif')


if __name__ == '__main__':
    main()
