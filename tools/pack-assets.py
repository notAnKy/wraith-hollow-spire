"""Packs what the game draws into src/assets/city.glb and hero.glb. Run after changing a model or using a new clip:

    python tools/pack-assets.py        (needs Pillow: pip install pillow)

The originals in public/assets are 48 MB. The ink look only reads their colour, so the relief, gloss and
light maps are left out, with the clean twins of the worn props, the clips he never plays, and
precision too fine to see (never in the clips: rounding them once made his spine spin).
"""
import io, json, os, struct
from array import array
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, '..', 'public', 'assets')
OUT = os.path.join(HERE, '..', 'src', 'assets')

# model -> the word its used parts have in their name (see placeStreetModels in src/render/models.js)
CITY = {'fire_hydrant': 'aged', 'metal_trash_can': 'rust', 'exterior_aircon_unit': 'rusted', 'street_lamp_02': '',
        'gothic_statue': '', 'modular_industrial_pipes_01': '', 'security_light': ''}
# every clip played in src/hero/wraith.js and src/render/streetlife.js
CLIPS = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Jump_Loop', 'Crouch_Idle_Loop', 'Roll']
KEEP = {'POSITION': 13, 'NORMAL': 8, 'TEXCOORD_0': 13, 'JOINTS_0': None, 'WEIGHTS_0': 12}  # bits kept after the point
SIZE = {5121: 1, 5123: 2, 5125: 4, 5126: 4}
PARTS = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Source:
    def __init__(self, path):
        self.path, self.dir = path, os.path.dirname(path)
        raw = open(path, 'rb').read()
        if raw[:4] == b'glTF':
            n = struct.unpack('<I', raw[12:16])[0]
            self.g, self.bin = json.loads(raw[20:20 + n]), raw[28 + n:]
        else:
            self.g = json.loads(raw)
            self.bin = open(os.path.join(self.dir, self.g['buffers'][0]['uri']), 'rb').read()


class Pack:
    def __init__(self):
        self.g = {'asset': {'version': '2.0', 'generator': 'tools/pack-assets.py'}, 'scene': 0, 'scenes': [{'nodes': []}],
                  'nodes': [], 'meshes': [], 'materials': [], 'textures': [], 'images': [], 'accessors': [], 'bufferViews': [],
                  'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'extensionsUsed': ['EXT_texture_webp'], 'extensionsRequired': ['EXT_texture_webp']}
        self.bin, self.done = bytearray(), {}

    def view(self, data):
        self.bin += b'\0' * (-len(self.bin) % 4)
        self.g['bufferViews'].append({'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(data)})
        self.bin += data
        return len(self.g['bufferViews']) - 1

    def once(self, key, make):
        if key not in self.done:
            self.done[key] = make()
        return self.done[key]

    def accessor(self, s, i, bits=None):
        def make():
            a = dict(s.g['accessors'][i])
            v = s.g['bufferViews'][a['bufferView']]
            assert 'byteStride' not in v and 'sparse' not in a
            at = v.get('byteOffset', 0) + a.pop('byteOffset', 0)
            data = s.bin[at:at + a['count'] * PARTS[a['type']] * SIZE[a['componentType']]]
            if bits is not None and a['componentType'] == 5126:
                k = 2.0 ** bits
                f = array('f', [round(x * k) / k for x in array('f', data)])
                data, n = f.tobytes(), PARTS[a['type']]
                if 'min' in a:
                    a['min'], a['max'] = [min(f[c::n]) for c in range(n)], [max(f[c::n]) for c in range(n)]
            a['bufferView'] = self.view(data)
            self.g['accessors'].append(a)
            return len(self.g['accessors']) - 1
        return self.once(('a', s.path, i, bits), make)

    def texture(self, s, i):
        uri = s.g['images'][s.g['textures'][i]['source']]['uri']

        def make():
            b = io.BytesIO()
            Image.open(os.path.join(s.dir, uri)).convert('RGB').save(b, 'WEBP', quality=82, method=6)
            self.g['images'].append({'mimeType': 'image/webp', 'bufferView': self.view(b.getvalue())})
            self.g['textures'].append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(self.g['images']) - 1}}})
            return len(self.g['textures']) - 1
        return self.once(('t', s.dir, uri), make)

    def material(self, s, i, colour):
        def make():
            m = {k: v for k, v in s.g['materials'][i].items() if k in ('name', 'alphaMode', 'alphaCutoff', 'doubleSided', 'emissiveFactor')}
            p = s.g['materials'][i].get('pbrMetallicRoughness', {})
            q = {'baseColorFactor': p['baseColorFactor']} if 'baseColorFactor' in p else {}
            if colour and 'baseColorTexture' in p:
                q['baseColorTexture'] = {'index': self.texture(s, p['baseColorTexture']['index'])}
            m['pbrMetallicRoughness'] = q
            self.g['materials'].append(m)
            return len(self.g['materials']) - 1
        return self.once(('m', s.path, i), make)

    def mesh(self, s, i, colour=True):
        m = s.g['meshes'][i]
        prims = [{'attributes': {k: self.accessor(s, v, KEEP[k]) for k, v in p['attributes'].items() if k in KEEP},
                  'indices': self.accessor(s, p['indices']), 'material': self.material(s, p['material'], colour)} for p in m['primitives']]
        self.g['meshes'].append({'name': m.get('name'), 'primitives': prims})
        return len(self.g['meshes']) - 1

    def save(self, name):
        self.bin += b'\0' * (-len(self.bin) % 4)
        self.g['buffers'] = [{'byteLength': len(self.bin)}]
        if not self.g['textures']:
            for k in ('textures', 'images', 'samplers', 'extensionsUsed', 'extensionsRequired'):
                del self.g[k]
        j = json.dumps(self.g, separators=(',', ':')).encode()
        j += b' ' * (-len(j) % 4)
        body = struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(self.bin), 0x004E4942) + self.bin
        open(os.path.join(OUT, name), 'wb').write(struct.pack('<4sII', b'glTF', 2, 12 + len(body)) + body)
        return 12 + len(body)


city = Pack()
for kit, word in CITY.items():
    s, kids = Source(os.path.join(SRC, 'models', kit, kit + '.gltf')), []
    for i in s.g['scenes'][0]['nodes']:
        n = s.g['nodes'][i]
        assert 'children' not in n
        if word in n['name']:
            city.g['nodes'].append({**n, 'mesh': city.mesh(s, n['mesh'])})
            kids.append(len(city.g['nodes']) - 1)
    city.g['nodes'].append({'name': 'kit_' + kit, 'children': kids})
    city.g['scenes'][0]['nodes'].append(len(city.g['nodes']) - 1)

hero = Pack()
s = Source(os.path.join(SRC, 'hero', 'Superhero_Male_FullBody.gltf'))
hero.g['nodes'] = [{**n, 'mesh': hero.mesh(s, n['mesh'], False)} if 'mesh' in n else n for n in s.g['nodes']]
hero.g['scenes'] = s.g['scenes']
hero.g['skins'] = [{**k, 'inverseBindMatrices': hero.accessor(s, k['inverseBindMatrices'])} for k in s.g['skins']]
at = {n.get('name'): i for i, n in enumerate(s.g['nodes'])}
a, hero.g['animations'], lost = Source(os.path.join(SRC, 'hero', 'UAL1_Standard.glb')), [], set()
for name in CLIPS:
    clip = next(c for c in a.g['animations'] if c['name'] == name)
    samplers, channels = [], []
    for c in clip['channels']:
        bone, path = a.g['nodes'][c['target']['node']]['name'], c['target']['path']
        if bone not in at:
            lost.add(bone)
            continue
        k = clip['samplers'][c['sampler']]
        samplers.append({'input': hero.accessor(a, k['input']), 'output': hero.accessor(a, k['output']), 'interpolation': k.get('interpolation', 'LINEAR')})
        channels.append({'sampler': len(samplers) - 1, 'target': {'node': at[bone], 'path': path}})
    hero.g['animations'].append({'name': name, 'samplers': samplers, 'channels': channels})

sizes = {'city': city.save('city.glb'), 'hero': hero.save('hero.glb')}
# the loading bar needs the unpacked sizes: the server only gives the compressed ones
open(os.path.join(OUT, 'sizes.json'), 'w', newline='\n').write(json.dumps(sizes) + '\n')
print(sizes, 'bones without a match:', sorted(lost))
