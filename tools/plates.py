"""Natural history prints for the room walls, made from the fish portraits."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter
C = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.cache')
os.makedirs(C + '/plates', exist_ok=True)
NAMES = {'clownfish-ocellaris': 'Amphiprion ocellaris', 'yellow-tang-yellow': 'Zebrasoma flavescens', 'blue-tang-regal': 'Paracanthurus hepatus',
         'royal-gramma-royal': 'Gramma loreto', 'angelfish-silver': 'Pterophyllum scalare', 'discus-turquoise': 'Symphysodon', 'goldfish-gold': 'Carassius auratus'}
rng = np.random.default_rng(2)
for key, latin in NAMES.items():
    W, H = 768, 1024
    n = np.array(Image.fromarray((rng.random((64, 48)) * 255).astype('uint8')).resize((W, H), Image.BICUBIC)) / 255
    paper = np.array([233, 226, 208]) * (.965 + .035 * n + .02 * rng.random((H, W)))[..., None]
    im = Image.fromarray(paper.clip(0, 255).astype('uint8'))
    f = Image.open(f'{C}/fish/{key}-portrait.png').convert('RGBA'); f.thumbnail((620, 560), Image.LANCZOS)
    im.paste(f, ((W - f.width) // 2, 430 - f.height // 2), f)
    d = ImageDraw.Draw(im); font = ImageFont.truetype('C:/Windows/Fonts/georgiai.ttf', 34)
    d.text((W / 2, 840), latin, fill=(58, 50, 40), font=font, anchor='mm')
    name = key.rsplit('-', 1)[0]
    im.filter(ImageFilter.GaussianBlur(.4)).save(f'{C}/plates/{name}.jpg', quality=92)
