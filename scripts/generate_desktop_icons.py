#!/usr/bin/env python3
"""Generate and verify onebis page and desktop icons from the 1536px master artwork."""

import filecmp
from pathlib import Path
import shutil
import statistics
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
ICONS_ROOT = "assets/icons"
MASTER = ROOT / ICONS_ROOT / "app-icon-1536.png"
SOURCE_RELATIVE = "web/public/app-icon.png"
MASTER_SIZE = 1536
SOURCE_CROP = 1216
SOURCE_SIZE = 1024
WINDOWS_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
ICONSET_SIZES = {
    "icon_16x16.png": 16,
    "icon_16x16@2x.png": 32,
    "icon_32x32.png": 32,
    "icon_32x32@2x.png": 64,
    "icon_128x128.png": 128,
    "icon_128x128@2x.png": 256,
    "icon_256x256.png": 256,
    "icon_256x256@2x.png": 512,
    "icon_512x512.png": 512,
    "icon_512x512@2x.png": 1024,
}
GENERATED = [
    SOURCE_RELATIVE,
    "electron/app-icon.ico",
    "electron/app-icon-linux.png",
    f"{ICONS_ROOT}/Icon.icon/Assets/mark.png",
    f"{ICONS_ROOT}/Icon.icon/icon.json",
]


def same_rendered_image(committed: Path, generated: Path) -> bool:
    """PNG/ICO 在不同 Pillow 或 zlib 构建下压缩字节会变，像素一致即视为同步。"""
    try:
        with Image.open(committed) as left, Image.open(generated) as right:
            if left.format != right.format:
                return False
            if left.format == "ICO":
                if sorted(left.ico.sizes()) != sorted(right.ico.sizes()):
                    return False
                return all(
                    left.ico.getimage(size).convert("RGBA").tobytes()
                    == right.ico.getimage(size).convert("RGBA").tobytes()
                    for size in left.ico.sizes()
                )
            if left.size != right.size or left.mode != right.mode:
                return False
            return left.convert("RGBA").tobytes() == right.convert("RGBA").tobytes()
    except Exception:
        return False


def same_generated_file(committed: Path, generated: Path) -> bool:
    if committed.suffix.lower() in {".png", ".ico"}:
        return same_rendered_image(committed, generated)
    return committed.is_file() and filecmp.cmp(committed, generated, shallow=False)


def derive_source(master: Image.Image) -> Image.Image:
    """居中裁掉母版四周留白，再缩成 1024 方图：网页图标从这里去底，桌面图标在这里补圆角底板。"""
    if master.size != (MASTER_SIZE, MASTER_SIZE):
        raise SystemExit(f"Expected a {MASTER_SIZE}x{MASTER_SIZE} master, got {master.size}")
    offset = (MASTER_SIZE - SOURCE_CROP) // 2
    cropped = master.crop((offset, offset, offset + SOURCE_CROP, offset + SOURCE_CROP))
    return cropped.resize((SOURCE_SIZE, SOURCE_SIZE), Image.Resampling.LANCZOS)


def make_transparent(source: Image.Image) -> Image.Image:
    """按书封蓝与纸白底的色度差分离 ob，去掉纸白底并还原半透明边缘。"""
    image = source.convert("RGB")
    width, height = image.size
    pixels = image.load()
    background = pixels[8, 8]
    chromas = [pixels[x, y][2] - pixels[x, y][0] for y in range(height) for x in range(width)]
    core = statistics.median([chroma for chroma in chromas if chroma > 6])
    if core <= 6:
        raise SystemExit("No blue artwork found in the source icon")
    out = Image.new("RGBA", image.size, (0, 0, 0, 0))
    out_pixels = out.load()
    for y in range(height):
        for x in range(width):
            pixel = pixels[x, y]
            alpha = (pixel[2] - pixel[0] - 6) / (core - 6)
            if alpha <= 0.015:
                continue
            alpha = min(alpha, 1.0)
            red, green, blue = (
                max(0, min(255, round((pixel[channel] - (1 - alpha) * background[channel]) / alpha)))
                for channel in range(3)
            )
            opacity = round(alpha * 255)
            if opacity < 3:
                continue
            out_pixels[x, y] = (red, green, blue, opacity)
    return out


def main() -> int:
    check = "--check" in sys.argv[1:]
    with tempfile.TemporaryDirectory(prefix="onebis-icons-") as temporary_name:
        temporary = Path(temporary_name)
        output = temporary / "out" if check else ROOT
        output.mkdir(parents=True, exist_ok=True)

        with Image.open(MASTER) as master:
            source_rgb = derive_source(master.convert("RGB"))
        source_path = output / SOURCE_RELATIVE
        source_path.parent.mkdir(parents=True, exist_ok=True)
        make_transparent(source_rgb).save(source_path, optimize=True)

        source = source_rgb.convert("RGBA")

        def tile_icon(box, radius):
            scale = 4
            mask = Image.new("L", (source.width * scale, source.height * scale), 0)
            ImageDraw.Draw(mask).rounded_rectangle(
                tuple(value * scale for value in box),
                radius=radius * scale,
                fill=255,
            )
            mask = mask.resize(source.size, Image.Resampling.LANCZOS)
            canvas = Image.new("RGBA", source.size, (0, 0, 0, 0))
            canvas.alpha_composite(
                Image.composite(source, Image.new("RGBA", source.size, (0, 0, 0, 0)), mask)
            )
            return canvas

        def save(image, relative):
            destination = output / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            image.save(destination)

        windows = tile_icon((64, 64, 960, 960), 204)
        (output / "electron").mkdir(parents=True, exist_ok=True)
        windows.save(
            output / "electron/app-icon.ico",
            format="ICO",
            sizes=[(size, size) for size in WINDOWS_SIZES],
            bitmap_format="png",
        )

        linux = tile_icon((80, 80, 944, 944), 196)
        save(
            linux.resize((512, 512), Image.Resampling.LANCZOS),
            "electron/app-icon-linux.png",
        )

        save(source, f"{ICONS_ROOT}/Icon.icon/Assets/mark.png")
        manifest = f"{ICONS_ROOT}/Icon.icon/icon.json"
        manifest_source = ROOT / manifest
        manifest_target = output / manifest
        if manifest_source.resolve() != manifest_target.resolve():
            manifest_target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(manifest_source, manifest_target)

        if sys.platform == "darwin":
            iconset = temporary / "App.iconset"
            iconset.mkdir()
            legacy_mac = tile_icon((96, 80, 928, 912), 190)
            for name, size in ICONSET_SIZES.items():
                legacy_mac.resize((size, size), Image.Resampling.LANCZOS).save(iconset / name)
            icns = output / "electron/app-icon.icns"
            icns.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(icns)], check=True)
            generated = GENERATED + ["electron/app-icon.icns"]
        else:
            if not check:
                print("非 macOS 环境保留已有 ICNS；更新它请在 macOS 上运行 npm run icons:desktop。")
            generated = GENERATED

        if check:
            different = [
                relative
                for relative in generated
                if not same_generated_file(ROOT / relative, output / relative)
            ]
            if different:
                print(f"图标资源未与 {MASTER.relative_to(ROOT)} 同步：", file=sys.stderr)
                print("\n".join(different), file=sys.stderr)
                print("运行 npm run icons:desktop 后提交生成结果。", file=sys.stderr)
                return 1
            print("图标资源与 1536 母版一致。")
        else:
            print(f"已从 {MASTER.relative_to(ROOT)} 生成源图、透明版与桌面图标。")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())