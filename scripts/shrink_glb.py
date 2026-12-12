#!/usr/bin/env python3
"""Shrink the textures inside a .glb (needs Pillow). Usage: python3 scripts/shrink_glb.py in.glb out.glb [max_px=1024] [jpeg_quality=82]"""
import io, json, struct, sys
from PIL import Image

def pad4(b, fill=b"\0"):
    return b + fill * (-len(b) % 4)

def main():
    src, dst = sys.argv[1], sys.argv[2]
    maxpx = int(sys.argv[3]) if len(sys.argv) > 3 else 1024
    q = int(sys.argv[4]) if len(sys.argv) > 4 else 82
    d = open(src, "rb").read()
    if d[:4] != b"glTF":
        sys.exit("not a .glb")
    jl = struct.unpack("<I", d[12:16])[0]
    j = json.loads(d[20:20 + jl])
    bl = struct.unpack("<I", d[20 + jl:24 + jl])[0]
    binc = d[28 + jl:28 + jl + bl]
    img_views = {im["bufferView"]: im for im in j.get("images", []) if "bufferView" in im}
    out, new_views = bytearray(), []
    for i, bv in enumerate(j["bufferViews"]):
        chunk = binc[bv.get("byteOffset", 0):bv.get("byteOffset", 0) + bv["byteLength"]]
        if i in img_views:
            im = img_views[i]
            pic = Image.open(io.BytesIO(chunk))
            pic.load()
            if max(pic.size) > maxpx:
                pic.thumbnail((maxpx, maxpx), Image.LANCZOS)
            buf = io.BytesIO()
            alpha = pic.mode in ("RGBA", "LA") or "transparency" in pic.info
            if alpha:
                pic.convert("RGBA").save(buf, "PNG", optimize=True)
                im["mimeType"] = "image/png"
            else:
                pic.convert("RGB").save(buf, "JPEG", quality=q, optimize=True)
                im["mimeType"] = "image/jpeg"
            chunk = buf.getvalue()
        while len(out) % 4:
            out.append(0)
        nv = dict(bv)
        nv["byteOffset"] = len(out)
        nv["byteLength"] = len(chunk)
        new_views.append(nv)
        out += chunk
    while len(out) % 4:
        out.append(0)
    j["bufferViews"] = new_views
    j["buffers"][0]["byteLength"] = len(out)
    jb = pad4(json.dumps(j, separators=(",", ":")).encode(), b" ")
    total = 12 + 8 + len(jb) + 8 + len(out)
    with open(dst, "wb") as f:
        f.write(b"glTF" + struct.pack("<II", 2, total))
        f.write(struct.pack("<I", len(jb)) + b"JSON" + jb)
        f.write(struct.pack("<I", len(out)) + b"BIN\0" + bytes(out))
    print(f"{len(d)/1e6:.1f} MB -> {total/1e6:.1f} MB  ({len(img_views)} images, max {maxpx}px)")

main()
