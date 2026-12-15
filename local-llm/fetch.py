from pathlib import Path
import os
import sys

from huggingface_hub import snapshot_download

hub = sys.argv[1]
dest = Path(sys.argv[2])
dest.mkdir(parents=True, exist_ok=True)
os.environ.setdefault("HF_ENDPOINT", "https://hf-mirror.com")

snapshot_download(repo_id=hub, local_dir=str(dest))
print(dest)
