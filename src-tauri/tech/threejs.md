---
id: threejs
name: three.js
area: 3D
kind: library
licence: MIT
osi: yes
version: 0.187.0 (vendored in DreamSuite's ui/vendor/three)
hosts: none
ports: none
keys: none
sources: https://github.com/mrdoob/three.js/releases, https://www.npmjs.com/package/three
---
## What it is
A JavaScript library that draws 3D scenes in the browser with WebGL.

## In DreamSuite
The 3D charts, the logic map and the play tester's 3D views use the vendored copy; its file hashes are listed in ui/vendor/three/VENDOR.json and tested.

## In a mission
A mission adds the three package in package.json. One copy of three.js per page.

## Keys
None.

## Upgrades
A new version is pinned by its hash first; 3D views are re-checked after it.
