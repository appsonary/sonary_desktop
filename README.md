# Sonary para computador

> Player de áudio para computador: **local, sem backend e sem contas**, com fontes de músicas externas isoladas. É o par do [app Android](https://github.com/appsonary/sonary_app) e segue os mesmos princípios.

**Estado:** protótipo (0.1.0), testado no Windows 11.

## Princípios

- **Sem backend.** Busca, áudio e downloads saem direto do seu computador. Não existe servidor do Sonary no caminho.
- **Seus dados ficam com você.** Músicas salvas, playlists, curtidas e histórico ficam no computador e funcionam sem internet e sem fonte conectada.
- **Nenhuma fonte embutida.** O Sonary não conhece nenhum serviço de streaming. Quem escolhe a fonte é você, em **Fonte de músicas**.
- **Código aberto**, sob GPL-3.0.

> **Aviso de responsabilidade:** o Sonary é um player independente e não hospeda, controla nem se responsabiliza pelo conteúdo, disponibilidade ou licenciamento de fontes externas instaladas pelo usuário.

## Rodar

Precisa do Node 22 ou mais novo.

| Comando | O que faz |
| :--- | :--- |
| `npm install` | Instala as dependências |
| `npm run dev` | Abre o programa com recarga automática |
| `npm run build` e `npm start` | Compila e abre a versão final |
| `npm run verify` | Tipos, estilo, testes e compilação |
| `npm run test:e2e` | Abre o programa de verdade e testa as telas |
| `npm run dist` | Gera o instalador em `release/` |

O instalador não é assinado: o Windows mostra o aviso do SmartScreen na primeira abertura.

## O que já funciona

Busca (músicas, artistas e links), página de artista e de álbum, rádio e fila contínua, letras sincronizadas, playlists e curtidas, salvar offline, exportar arquivo, backup, histórico, teclas de mídia e retomada de onde parou.

**Ainda não:** abrir músicas e pastas do computador, backup compatível com o app Android, importação de playlists de outros serviços, login e atualização automática.

## Como funciona

```text
Interface (React)  ──window.sonary──►  Processo principal  ──RPC──►  Janela isolada
telas, fila, player                    firewall, SHA-256,            código da fonte
banco local e músicas salvas ◄─áudio── canal sonary-media://         sem rede, Node ou disco
```

| Pasta | Responsabilidade |
| :--- | :--- |
| `src/main/extension` | Manifesto, instalação, firewall de rede e janela isolada da fonte |
| `src/main/media` | Canal de áudio: trechos, retomada após queda e renovação de endereço |
| `src/preload` | Pontes mínimas entre os processos |
| `src/shared/ipc.ts` | Contrato entre o processo principal e a interface |
| `src/renderer` | Telas, player, banco local (IndexedDB) e arquivos salvos (OPFS) |

### Proteções da fonte

- Instalação em duas etapas, com os endereços autorizados à vista.
- SHA-256 conferido na instalação e em toda abertura.
- Só HTTPS e só domínios declarados em `allowedHosts`. IPs e endereços locais são sempre bloqueados, inclusive em redirecionamentos.
- O código da fonte roda numa janela oculta com sandbox, CSP `default-src 'none'`, sem cookies e sem acesso à interface.
- A interface nunca recebe a URL original do áudio nem os cabeçalhos.

### Criar uma fonte

O formato é o mesmo do app Android: um `manifest.json` (schema v1) e um `bundle.js` que chama `globalThis.__SONARY_REGISTER_PROVIDER__(provider)`, publicados no GitHub.

```json
{
  "schemaVersion": 1,
  "id": "minha-fonte",
  "name": "Minha Fonte",
  "version": "1.0.0",
  "repo": "https://github.com/usuario/repositorio",
  "entry": "./bundle.js",
  "sha256": "<sha256 do bundle.js em hexadecimal>",
  "allowedHosts": ["api.exemplo.com"]
}
```

Os métodos usados estão em `PROVIDER_METHODS`, em [`src/shared/ipc.ts`](./src/shared/ipc.ts), mais `getAudioStream` e `invalidateStreamCache`.

Quem compila a própria versão pode definir uma fonte padrão com `SONARY_DEFAULT_PROVIDER_URL` (veja [`.env.example`](./.env.example)). No código aberto ela é vazia.

## Contribuir

Abra uma issue ou um pull request em português ou inglês. Rode `npm run verify` antes de enviar e não inclua no núcleo código específico de um serviço de streaming: isso pertence a uma fonte.

## Licença

Distribuído sob a [GNU General Public License v3.0](./LICENSE). Você pode usar, estudar, modificar e redistribuir, desde que versões derivadas mantenham a mesma licença e o código aberto. Letras fornecidas por [LRCLIB](https://lrclib.net). Fonte Roboto sob SIL Open Font License.
