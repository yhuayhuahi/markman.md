import { useEffect, useState } from "react";
import { abrir_boveda } from "./services/ipc";
import type { VaultNode } from "./types/contracts";

export function App() {
  const [rootNode, setRootNode] = useState<VaultNode | null>(null);

  useEffect(() => {
    void abrir_boveda("/mock-vault").then(setRootNode);
  }, []);

  return (
    <main>
      <h1>markman.md</h1>
      <p>
        {rootNode
          ? `Bóveda mock cargada: ${rootNode.name}`
          : "Inicializando contrato..."}
      </p>
    </main>
  );
}
