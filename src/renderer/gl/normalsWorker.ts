import { characterNormals } from './characterNormals';
import type { CharacterMaterialClass } from '../pokemonProfiles';

// Normal maps take 2 ms (128 px) to 28 ms (384 px HD) on a phone-class CPU. Baking them here
// keeps quality switches and Ultra close-ups from stalling the frame that first shows a sprite.
interface NormalsRequest {
  id: number;
  pixels: Uint8ClampedArray;
  size: number;
  material?: CharacterMaterialClass;
}

self.onmessage = (event: MessageEvent<NormalsRequest>) => {
  const { id, pixels, size, material } = event.data;
  const normals = characterNormals(pixels, size, material);
  (self as unknown as Worker).postMessage({ id, normals }, [normals.buffer]);
};
