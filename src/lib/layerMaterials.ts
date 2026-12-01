import { createOpticalMaterial, type MaterialDefinition, type MaterialRegistry } from './opticalMaterials';
import type { Layer } from './tmm';

export interface EditableLayer extends Layer { customDefinition?: MaterialDefinition }

/** Resolve layer-local overrides without modifying the shared catalog or serialized layer names. */
export function resolveLayerMaterials(layers: EditableLayer[], catalog: MaterialRegistry) {
  const materials = { ...catalog };
  const resolvedLayers = layers.map((layer, index) => {
    if (!layer.customDefinition) return layer;
    const key = `layer-override-${index}`;
    materials[key] = createOpticalMaterial(catalog[layer.material]?.name ?? layer.material, layer.customDefinition);
    return { ...layer, material: key };
  });
  return { materials, layers: resolvedLayers };
}
