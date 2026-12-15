#!/usr/bin/env python3
"""Generate and verify Onebis desktop icons from the web artwork."""

import filecmp
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "web/public/app-icon.png"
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
    "electron/app-icon.ico",
    "electron/app-icon-linux.png",
    "build/icons/macos/Icon.icon/Assets/book.png",
    "build/icons/macos/Icon.icon/icon.json",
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


def main() -> int:
    check = "--check" in sys.argv[1:]
    with tempfile.TemporaryDirectory(prefix="onebis-icons-") as temporary_name:
        temporary = Path(temporary_name)
        output = temporary / "out" if check else ROOT
        output.mkdir(parents=True, exist_ok=True)
        source = Image.open(SOURCE).convert("RGBA")
        if source.size != (1024, 1024):
            raise SystemExit(f"Expected a 1024x1024 source, got {source.size}")

        def rounded_mask(box, radius):
            mask = Image.new("L", source.size, 0)
            ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
            return mask

        def plated_icon(box, radius, artwork_size, artwork_position, outline_width):
            canvas = Image.new("RGBA", source.size, (0, 0, 0, 0))
            draw = ImageDraw.Draw(canvas)
            draw.rounded_rectangle(
                box,
                radius=radius,
                fill=(255, 255, 255, 255),
                outline=(211, 218, 228, 255),
                width=outline_width,
            )
            artwork = source.resize((artwork_size, artwork_size), Image.Resampling.LANCZOS)
            layer = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
            layer.alpha_composite(artwork, artwork_position)
            canvas.alpha_composite(
                Image.composite(
                    layer,
                    Image.new("RGBA", canvas.size, (0, 0, 0, 0)),
                    rounded_mask(box, radius),
                )
            )
            return canvas

        def save(image, relative):
            destination = output / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            image.save(destination)

        windows = plated_icon((64, 64, 960, 960), 204, 824, (100, 100), 4)
        (output / "electron").mkdir(parents=True, exist_ok=True)
        windows.save(
            output / "electron/app-icon.ico",
            format="ICO",
            sizes=[(size, size) for size in WINDOWS_SIZES],
            bitmap_format="png",
        )

        linux = plated_icon((80, 80, 944, 944), 196, 800, (112, 112), 4)
        save(
            linux.resize((512, 512), Image.Resampling.LANCZOS),
            "electron/app-icon-linux.png",
        )

        foreground = Image.new("RGBA", source.size, (0, 0, 0, 0))
        artwork = source.resize((860, 860), Image.Resampling.LANCZOS)
        foreground.alpha_composite(artwork, (82, 82))
        save(foreground, "build/icons/macos/Icon.icon/Assets/book.png")
        manifest = "build/icons/macos/Icon.icon/icon.json"
        manifest_source = ROOT / manifest
        manifest_target = output / manifest
        if manifest_source.resolve() != manifest_target.resolve():
            manifest_target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(manifest_source, manifest_target)

        if sys.platform == "darwin":
            iconset = temporary / "App.iconset"
            iconset.mkdir()
            legacy_mac = plated_icon((96, 80, 928, 912), 190, 790, (117, 111), 3)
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
                print("桌面图标未与 web/public/app-icon.png 同步：", file=sys.stderr)
                print("\n".join(different), file=sys.stderr)
                print("运行 npm run icons:desktop 后提交生成结果。", file=sys.stderr)
                return 1
            print("桌面图标与源图一致。")
        else:
            print(f"已从 {SOURCE.relative_to(ROOT)} 生成桌面图标。")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
