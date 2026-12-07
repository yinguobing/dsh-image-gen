#!/usr/bin/env python3
"""从合并的 Qwen-VL safetensors 里抽出视觉塔，重命名成 sd.cpp 期望的前缀。

ComfyUI 那套权重把视觉塔和语言模型打包在一个文件里，张量名是 `model.visual.*`；
而 sd.cpp 的 `--llm_vision` 找的是 `text_encoders.llm.visual.*`，直接喂同一个文件会报
    Conditioner model tensor 'text_encoders.llm.visual.blocks.0...' not in model metadata
只用 --llm 做文生图时这些张量被跳过，所以不会暴露；一旦要编辑参考图就必须拆开。

用法：
    python3 tools/extract-vision.py <合并权重.safetensors> [输出.safetensors]
"""
import json
import struct
import sys
from pathlib import Path

PREFIX_IN = 'model.visual.'
PREFIX_OUT = 'text_encoders.llm.visual.'
CHUNK = 64 * 1024 * 1024


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    src = Path(sys.argv[1])
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else src.with_name(src.stem + '_vision.safetensors')

    with src.open('rb') as handle:
        header_len = struct.unpack('<Q', handle.read(8))[0]
        header = json.loads(handle.read(header_len))
        data_base = 8 + header_len

        keys = [k for k in header if k != '__metadata__' and k.startswith(PREFIX_IN)]
        if not keys:
            print(f'{src} 里没有 {PREFIX_IN}* 张量，可能已经拆过了')
            return 1

        out_header, spans, offset = {}, [], 0
        for key in keys:
            spec = header[key]
            start, end = spec['data_offsets']
            size = end - start
            out_header[PREFIX_OUT + key[len(PREFIX_IN):]] = {
                'dtype': spec['dtype'], 'shape': spec['shape'],
                'data_offsets': [offset, offset + size],
            }
            spans.append((start, size))
            offset += size

        blob = json.dumps(out_header, separators=(',', ':')).encode()
        blob += b' ' * ((8 - len(blob) % 8) % 8)

        with dst.open('wb') as out:
            out.write(struct.pack('<Q', len(blob)))
            out.write(blob)
            for start, size in spans:
                handle.seek(data_base + start)
                remaining = size
                while remaining > 0:
                    chunk = handle.read(min(CHUNK, remaining))
                    if not chunk:
                        raise SystemExit('源文件读取中断')
                    out.write(chunk)
                    remaining -= len(chunk)

    print(f'{len(keys)} 个视觉张量 → {dst}  ({dst.stat().st_size / 1024**3:.2f} GB)')
    print('启动时加：--llm_vision', dst)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
