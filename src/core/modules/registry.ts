import type { ModuleManifest } from "./types";

// Cada pasta em src/modules/<nome>/ com um manifest.ts vira uma entrada do menu.
// Adicionar uma aba nova = criar a pasta e o manifesto. Nada mais no núcleo.
const arquivos = import.meta.glob<{ default: ModuleManifest }>("../../modules/*/manifest.ts", { eager: true });

export const modulos: ModuleManifest[] = Object.entries(arquivos)
  .map(([caminho, mod]) => {
    if (!mod.default) throw new Error(`Manifesto sem export default: ${caminho}`);
    return mod.default;
  })
  .sort((a, b) => a.ordem - b.ordem);

const ids = new Set<string>();
for (const m of modulos) {
  if (ids.has(m.id)) throw new Error(`Dois módulos com o mesmo id: ${m.id}`);
  ids.add(m.id);
}
