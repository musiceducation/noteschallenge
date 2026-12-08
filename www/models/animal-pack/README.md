# Animal pack weight

Four classroom characters (shiba, cat, panda, bunny), each with idle / walk / jump.

The pack used to be **36,406,108 bytes** (~35.6 MB). Each clip file embedded the same 2048² JPEG (identical md5 within a species): shiba 3.00 MB, cat 2.51 MB, panda 1.66 MB, bunny 1.85 MB.

What changed:

- Idle keeps the mesh, skin, and texture. The JPEG is resampled to 1024² at quality 82 (same picture, no posterize). Means stayed in the painted-fur range (about 129–173), not black.
- Walk and jump keep the same animation bytes and bone names, and drop the duplicated mesh, skin, and JPEG. The page only plays those clips on the idle rig.

Result: **4,460,732 bytes** (about 4.3 MB), both `models/animal-pack` and `www/models/animal-pack`.
