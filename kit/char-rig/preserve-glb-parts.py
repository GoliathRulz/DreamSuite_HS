# Flow: Copy retained model parts and remap references into the combined binary.
# Works with: the character specification and surface library.
# char-rig/preserve-glb-parts.py - retain original rig/untouched parts during LOD assembly.
# Character acceptance requires unchanged facial identity and reuse of existing fixes (R-13).
# A Blender roundtrip changed a flying actor's wing rest shape. Transfer only explicitly
# reduced nonfacial primitives into the original container instead. Reads GLBs and
# writes a candidate; never modifies the master or certifies art/device acceptance.
# Unreferenced accessor/view bytes are removed after assembly; untouched payloads
# are copied byte for byte. Refuses sparse data and multi-buffer containers.
import copy
import json
import struct
from pathlib import Path


# Separate the model document from its binary chunks.
def read_glb(path):
    data = Path(path).read_bytes()
    magic, version, total = struct.unpack_from('<III', data)
    if magic != 0x46546c67 or version != 2 or total != len(data):
        raise ValueError('Expected a complete GLB v2')
    length, kind = struct.unpack_from('<II', data, 12)
    if kind != 0x4e4f534a:
        raise ValueError('Expected GLB JSON chunk')
    binary_length, binary_kind = struct.unpack_from('<II', data, 20 + length)
    if binary_kind != 0x004e4942 or binary_length != len(data) - 28 - length:
        raise ValueError('Expected one complete embedded binary chunk')
    return json.loads(data[20:20 + length]), data[28 + length:]


# Repack retained buffer ranges and update their offsets.
def compact_buffers(model, binary):
    # Only standard embedded GLB accessors are supported. Unknown extension-owned
    # buffer references must be reviewed rather than silently discarded.
    def extension_references(value):
        if isinstance(value, dict):
            return any(key in ['bufferView', 'accessor'] or extension_references(item)
                       for key, item in value.items())
        return isinstance(value, list) and any(extension_references(item) for item in value)

    # Check extension compatibility before copying model parts.
    def check_extensions(value):
        if isinstance(value, dict):
            if extension_references(value.get('extensions', {})):
                raise ValueError('Extension-owned buffers require dedicated compaction')
            for item in value.values():
                check_extensions(item)
        elif isinstance(value, list):
            for item in value:
                check_extensions(item)

    check_extensions(model)
    required = set()
    for mesh in model.get('meshes', []):
        for primitive in mesh['primitives']:
            required.update(primitive['attributes'].values())
            if 'indices' in primitive:
                required.add(primitive['indices'])
            for target in primitive.get('targets', []):
                required.update(target.values())
    for skin in model.get('skins', []):
        if 'inverseBindMatrices' in skin:
            required.add(skin['inverseBindMatrices'])
    for animation in model.get('animations', []):
        for sampler in animation['samplers']:
            required.update([sampler['input'], sampler['output']])
    indices = {old: new for new, old in enumerate(sorted(required))}
    kept = [model['accessors'][old] for old in sorted(required)]
    for accessor_row in kept:
        if 'sparse' in accessor_row:
            raise ValueError('Sparse accessors need dedicated compaction')
    used_views = {row['bufferView'] for row in kept if 'bufferView' in row}
    used_views.update(image['bufferView'] for image in model.get('images', []) if 'bufferView' in image)
    view_indices = {old: new for new, old in enumerate(sorted(used_views))}
    compact = bytearray()
    kept_views = []
    for old in sorted(used_views):
        view = copy.deepcopy(model['bufferViews'][old])
        if view['buffer'] != 0:
            raise ValueError('Only embedded single-buffer GLBs can be compacted')
        start = view.get('byteOffset', 0)
        while len(compact) % 4:
            compact.append(0)
        view['byteOffset'] = len(compact)
        compact.extend(binary[start:start + view['byteLength']])
        kept_views.append(view)
    for mesh in model.get('meshes', []):
        for primitive in mesh['primitives']:
            primitive['attributes'] = {key: indices[value] for key, value in primitive['attributes'].items()}
            if 'indices' in primitive:
                primitive['indices'] = indices[primitive['indices']]
            for target in primitive.get('targets', []):
                for key in target:
                    target[key] = indices[target[key]]
    for skin in model.get('skins', []):
        if 'inverseBindMatrices' in skin:
            skin['inverseBindMatrices'] = indices[skin['inverseBindMatrices']]
    for animation in model.get('animations', []):
        for sampler in animation['samplers']:
            sampler['input'] = indices[sampler['input']]
            sampler['output'] = indices[sampler['output']]
    for row in kept + model.get('images', []):
        if 'bufferView' in row:
            row['bufferView'] = view_indices[row['bufferView']]
    model['accessors'] = kept
    model['bufferViews'] = kept_views
    return compact


# Keep joint ordering, node transforms and materials from the original. Only matching
# single-primitive mesh attributes/indices are imported; sparse/morph cases need review.
def preserve_parts(source_path, reduced_path, output_path, mesh_names):
    if Path(source_path).resolve() == Path(output_path).resolve():
        raise ValueError('Never overwrite the original master')
    source, binary = read_glb(source_path)
    reduced, donor = read_glb(reduced_path)
    if len(source.get('skins', [])) != 1 or len(reduced.get('skins', [])) != 1:
        raise ValueError('Part transfer currently requires exactly one skin')
    joints = lambda model: [model['nodes'][index]['name'] for index in model['skins'][0]['joints']]
    if joints(source) != joints(reduced):
        raise ValueError('Joint ordering differs; never copy skin indices blindly')
    result = copy.deepcopy(source)
    chunks = bytearray(binary)
    views = {}
    accessors = {}

    # Copy an accessor and remap its buffer references.
    def import_accessor(index):
        if index in accessors:
            return accessors[index]
        row = copy.deepcopy(reduced['accessors'][index])
        if 'sparse' in row:
            raise ValueError('Sparse accessors need dedicated transfer')
        view_index = row['bufferView']
        if view_index not in views:
            view = copy.deepcopy(reduced['bufferViews'][view_index])
            if view['buffer'] != 0:
                raise ValueError('External buffers are unsupported')
            start = view.get('byteOffset', 0)
            length = view['byteLength']
            while len(chunks) % 4:
                chunks.append(0)
            view['byteOffset'] = len(chunks)
            chunks.extend(donor[start:start + length])
            views[view_index] = len(result['bufferViews'])
            result['bufferViews'].append(view)
        row['bufferView'] = views[view_index]
        accessors[index] = len(result['accessors'])
        result['accessors'].append(row)
        return accessors[index]

    changed = []
    for name in mesh_names:
        node = next(node for node in result['nodes'] if node.get('name') == name)
        match = next(node for node in reduced['nodes'] if node.get('name') == name)
        for transform in ['matrix', 'translation', 'rotation', 'scale']:
            if node.get(transform) != match.get(transform):
                raise ValueError(f'{name}: node transform differs; convert coordinates before transfer')
        original_mesh = result['meshes'][node['mesh']]
        candidate_mesh = reduced['meshes'][match['mesh']]
        if len(original_mesh['primitives']) != 1 or len(candidate_mesh['primitives']) != 1:
            raise ValueError(f'{name}: expected one material primitive')
        original_primitive = original_mesh['primitives'][0]
        primitive = copy.deepcopy(candidate_mesh['primitives'][0])
        if 'targets' in primitive or 'targets' in original_primitive:
            raise ValueError(f'{name}: expression morphs require dedicated transfer')
        primitive['attributes'] = {key: import_accessor(value) for key, value in primitive['attributes'].items()}
        primitive['indices'] = import_accessor(primitive['indices'])
        primitive['material'] = original_primitive['material']
        original_mesh['primitives'] = [primitive]
        changed.append(name)
    chunks = compact_buffers(result, chunks)
    result['buffers'][0]['byteLength'] = len(chunks)
    encoded = json.dumps(result, separators=(',', ':')).encode()
    encoded += b' ' * ((-len(encoded)) % 4)
    chunks.extend(b'\0' * ((-len(chunks)) % 4))
    body = struct.pack('<II', len(encoded), 0x4e4f534a) + encoded
    body += struct.pack('<II', len(chunks), 0x004e4942) + chunks
    Path(output_path).write_bytes(struct.pack('<III', 0x46546c67, 2, 12 + len(body)) + body)
    return changed
