"""Build loop previews from capture-animation-review.mjs frames (requires Pillow)."""
import json
from pathlib import Path
from PIL import Image, ImageDraw

root = Path('test-results/animation-frames')
out = Path('docs/unit-model-review/animation')
out.mkdir(parents=True, exist_ok=True)
entries = json.loads(Path('public/models/units/manifest.json').read_text())['entries']
figures = {'infantry', 'militia', 'garrison', 'mountain', 'paratrooper', 'marine', 'engineer'}
count = 0
for e in entries:
    for pose in ('move', 'combat'):
        paths = sorted((root / e['key']).glob(pose + '-*.png'))
        if not paths:
            continue
        assert len(paths) == 16, (e['key'], pose, len(paths))
        frames = [Image.open(p).convert('RGB') for p in paths]
        assert all(im.size == (384, 384) for im in frames)
        duration = ((1.35 if e['id'] in figures else 1.5 if e['id'] == 'cavalry' else 1.7)
                    if pose == 'combat' else (1.04 if e['id'] in figures else .82 if e['id'] == 'cavalry' else 1.15))
        sheet = Image.new('RGB', (768, 864), '#222c32')
        draw = ImageDraw.Draw(sheet)
        for i, frame in enumerate(frames):
            x, y = (i % 4) * 192, (i // 4) * 216
            sheet.paste(frame.resize((192, 192), Image.Resampling.LANCZOS), (x, y + 24))
            draw.text((x + 5, y + 6), f'{pose} | {i/16:.3f}', fill='white')
        stem = out / (e['key'] + '-' + pose)
        sheet.save(stem.with_suffix('.png'), optimize=True)
        # Distribute rounding error over the loop instead of changing its duration.
        delays = [10 * (round((i+1)*duration*100/16)-round(i*duration*100/16)) for i in range(16)]
        frames[0].save(stem.with_suffix('.gif'), save_all=True, append_images=frames[1:], duration=delays, loop=0, disposal=2, optimize=True)
        count += 1
print(f'Composed {count} loops')
