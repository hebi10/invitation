#!/usr/bin/env python3
"""Generate launcher icons and stage the reviewed Korean Play artwork."""
import argparse,hashlib,json,math
from pathlib import Path
from PIL import Image,ImageDraw
BG=(249,248,245); INK=(36,37,36); ROSE=(169,117,114); LINE=(213,211,206)
NAMES=[f'invitation-phone-{i:02d}-{n}-1080x1920.png' for i,n in enumerate(['overview','themes','create','media','venue','preview','share','manage'],1)]

def icon(size):
    k=3; W=1024*k; a=Image.new('RGBA',(W,W),BG+(255,));d=ImageDraw.Draw(a)
    def P(x,y):return(round(x*k),round(y*k))
    def B(*a):return tuple(round(t*k) for t in a)
    d.rounded_rectangle(B(240,398,784,731),radius=32*k,fill=(222,215,209),outline=INK,width=11*k)
    d.rounded_rectangle(B(320,287,704,546),radius=10*k,fill=(255,254,251),outline=INK,width=10*k)
    d.ellipse(B(435,344,522,426),outline=ROSE,width=14*k);d.ellipse(B(500,344,587,426),outline=ROSE,width=14*k)
    d.line([P(384,468),P(640,468)],fill=LINE,width=10*k)
    d.polygon([P(245,478),P(512,641),P(779,478),P(779,714),P(245,714)],fill=BG)
    d.line([P(245,478),P(512,641),P(779,478)],fill=INK,width=11*k,joint='curve')
    d.line([P(245,712),P(447,585)],fill=INK,width=9*k);d.line([P(779,712),P(577,585)],fill=INK,width=9*k)
    d.line([P(245,715),P(779,715)],fill=INK,width=10*k)
    heart=[]
    for t in range(120):
        t=t*2*math.pi/120;heart.append(P(512+4.0*16*math.sin(t)**3,564-3.3*(13*math.cos(t)-5*math.cos(2*t)-2*math.cos(3*t)-math.cos(4*t))))
    d.polygon(heart,fill=ROSE)
    return a.resize((size,size),Image.Resampling.LANCZOS)
def make_icons():
    for name,n in [('apps/mobile/assets/icon-v3.png',1024),('apps/mobile/store/icon.png',512),('apps/mobile/store/ko-KR/icon.png',512)]:
        path=Path(name);path.parent.mkdir(parents=True,exist_ok=True);icon(n).save(path,'PNG',compress_level=9)
        print(name,hashlib.sha256(path.read_bytes()).hexdigest())
def make_screens(source, target):
    # The committed files are the approved final layouts. Do not render old titles
    # or crop a second time when moving them to the Play publishing artifact.
    manifest = json.loads((source / "manifest.json").read_text(encoding="utf-8"))
    records = manifest["assets"]
    if len(records) != len(NAMES):
        raise ValueError("Expected exactly eight screenshots")
    store = Path(__file__).resolve().parents[1] / "apps/mobile/store/ko-KR"
    items = [(source / name, row, (1080, 1920)) for name, row in zip(NAMES, records)]
    items.append((store / "feature-graphic.png", manifest["feature_graphic"], (1024, 500)))
    target.mkdir(parents=True, exist_ok=True)
    for path, record, dimensions in items:
        data = path.read_bytes()
        if (record["file"] != path.name or record["size_bytes"] != len(data)
                or hashlib.sha256(data).hexdigest() != record["sha256"]):
            raise ValueError("Source mismatch: " + path.name)
        with Image.open(path) as img:
            if img.format != "PNG" or img.mode != "RGB" or img.size != dimensions:
                raise ValueError("Incorrect PNG: " + path.name)
            img.verify()
        (target / path.name).write_bytes(data)
    (target / "title.txt").write_bytes((store / "title.txt").read_bytes())
    (target / "manifest.json").write_bytes((source / "manifest.json").read_bytes())
    print("Staged the exact ko-KR title, feature graphic and eight screenshots in", target)

def main():
    p=argparse.ArgumentParser();p.add_argument('--icon-only',action='store_true');p.add_argument('--screenshots-only',action='store_true');p.add_argument('--source',type=Path,default=Path('store-assets/invitation/ko-KR'));p.add_argument('--target',type=Path,default=Path('artifacts/store-refresh/ko-KR'));args=p.parse_args()
    if not args.screenshots_only:make_icons()
    if not args.icon_only:make_screens(args.source,args.target)
if __name__=='__main__':main()
