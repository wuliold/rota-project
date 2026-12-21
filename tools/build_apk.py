#!/usr/bin/env python3
"""
从已签名的基线 APK 生成一个新版本 APK：
1. 原地修改 AndroidManifest.xml 的 versionCode / versionName（等长字节替换，不改结构）
2. 原地修改 classes.dex 里的 UA 版本字符串（等长），并重算 dex 校验和
3. 重新打包成 zip（保持条目顺序/压缩方式与基线一致）
4. 交给 apksig (SignApk.java) 重签 v1+v2+v3

用法：python tools/build_apk.py <输入APK> <输出未签APK> <versionCode> <versionName>
"""
import sys
import zipfile
import struct
import zlib
import hashlib

src, dst = sys.argv[1], sys.argv[2]
new_code = int(sys.argv[3])
new_name = sys.argv[4]

zin = zipfile.ZipFile(src, "r")
infos = zin.infolist()
data = {info.filename: zin.read(info.filename) for info in infos}
zin.close()

# ---------- AndroidManifest.xml ----------
m = bytearray(data["AndroidManifest.xml"])

# versionCode: Res_value(size=8,res0=0,type=0x10 INT_DEC,data=old)
def find_all(hay, needle):
    out = []
    i = 0
    while True:
        j = hay.find(needle, i)
        if j < 0:
            break
        out.append(j)
        i = j + 1
    return out

# 找出当前 versionCode 值：Res_value(size=8,res0=0,type=0x10,data) 共 8 字节，data 在偏移 4
found = False
for old_code in (11, 12, 13):
    for pos in find_all(bytes(m), struct.pack("<HBBI", 8, 0, 0x10, old_code)):
        struct.pack_into("<I", m, pos + 4, new_code)
        found = True
        break
    if found:
        break
if not found:
    raise SystemExit("versionCode field not found")

# versionName 字符串：定位 string pool 里 "1.3.1"（UTF-16LE），等长替换
def replace_utf16(hay: bytearray, old: str, new: str) -> bool:
    ob = old.encode("utf-16-le")
    nb = new.encode("utf-16-le")
    if len(ob) != len(nb):
        raise SystemExit(f"versionName length mismatch: {old} vs {new}")
    poss = find_all(bytes(hay), ob)
    if not poss:
        return False
    for p in poss:
        hay[p:p+len(nb)] = nb
    return True

# 只替换长度与旧值相同、且看起来像版本号的串；当前基线是 1.3.1
if not replace_utf16(m, "1.3.1", new_name):
    if not replace_utf16(m, "1.3.3", new_name):
        raise SystemExit("versionName string not found")

data["AndroidManifest.xml"] = bytes(m)

# ---------- classes.dex ----------
d = bytearray(data["classes.dex"])
# UA 字符串 "JiqunApp/1.3.1" -> "JiqunApp/1.3.3" (MUTF-8, 等长)
def replace_ascii(hay: bytearray, old: bytes, new: bytes) -> bool:
    if len(old) != len(new):
        raise SystemExit("UA length mismatch")
    poss = find_all(bytes(hay), old)
    if not poss:
        return False
    for p in poss:
        hay[p:p+len(new)] = new
    return True

if not replace_ascii(d, b"JiqunApp/1.3.1", b"JiqunApp/" + new_name.encode()):
    replace_ascii(d, b"JiqunApp/1.3.3", b"JiqunApp/" + new_name.encode())

# 重算 dex header。注意顺序：
#   signature @0x0c = sha1(data[0x20:])  （只覆盖 signature 之后的内容）
#   checksum  @0x08 = adler32(data[0x0c:])（覆盖 signature 字段本身！）
# 所以必须先写 signature，再算 checksum，否则 checksum 算的是旧 signature。
signature = hashlib.sha1(bytes(d[0x20:])).digest()
d[0x0c:0x20] = signature
checksum = zlib.adler32(bytes(d[0x0c:])) & 0xffffffff
struct.pack_into("<I", d, 0x08, checksum)
data["classes.dex"] = bytes(d)

# ---------- 重新打包 ----------
zout = zipfile.ZipFile(dst, "w")
for info in infos:
    ninfo = zipfile.ZipInfo(info.filename, date_time=info.date_time)
    ninfo.compress_type = info.compress_type
    ninfo.external_attr = info.external_attr
    ninfo.internal_attr = info.internal_attr
    ninfo.create_system = info.create_system
    ninfo.comment = info.comment
    zout.writestr(ninfo, data[info.filename])
zout.close()

print(f"BUILT unsigned: {dst}")
print(f"  versionCode={new_code} versionName={new_name}")
print(f"  dex checksum={hex(checksum)} signature={signature.hex()[:16]}...")
