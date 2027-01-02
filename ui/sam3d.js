// sam3d.js - SAMANTHA IN VR: her 3D model, standing beside the logic map in the headset. Normal screens keep her art.
//
//   const her = await samantha({ renderer, reduced })
//   her.group          add it to the scene; her feet are at its origin and she faces +Z
//   her.hit            an unseen box round her, for a pointer to find
//   her.play(name)     one of her moves (wave, present, tip, careful, book, confident, kiss), then back to standing
//   her.update(sec)    every frame: her move, her blink and her mouth
//   her.dispose()      frees the GPU
//
// Her mouth follows her own recorded voice: avatar.js hears the sound and names one of five mouths, the same one her
//   2D portrait shows, and it is eased onto her 3D lips here. While she talks she changes pose now and then. Reduced
//   motion keeps her standing still; her lips still follow her voice. Her gold is real metal, so she brings a small
//   studio of her own to reflect; only her materials use it.
// Flow: space.js loads this file when a headset session starts, adds her group and calls update each frame; the shape
//   comes from ui/sam3d/ (written by tools/sam3d-pack.mjs), as a script and pictures of the app's own, never a fetch.
// Works with: ui/space.js, ui/character.js, ui/avatar.js (SamAvatar.mouth), ui/sam3d/, ui/vendor/three/.
import { character } from './character.js';
import { META, BIN } from './sam3d/model.js';

// Builds Samantha from her own pack, with the same local voice as her portrait.
export function samantha({ renderer, reduced = false, caption }) {
  return character({
    renderer,
    reduced,
    caption,
    pack: {
      META,
      BIN,
      folder: 'sam3d',
      name: 'samantha',
      height: 1.68,
      sourceHeight: 1.91,
      personality: 'storyteller',
    },
    voice: {
      mouth: () => window.SamAvatar?.mouth?.(),
      level: () => window.SamAvatar?.level?.() || 0,
      speak: (text, done) => (window.SamStage ? window.SamStage.speak([text], done) : done()),
      stop: () => window.SamStage?.hush(),
    },
  });
}
