# Eudorya — The World Chronicle

Enciclopédia local e offline apresentada como um códice de fantasia. O livro aberto, as folhas deformáveis, a capa articulada, as sombras e a navegação por rato, toque e teclado vêm do motor Three.js do [The Book of Qbject](https://github.com/Qbject/the-book-of-qbject). O código desse motor e o respetivo aviso MIT estão em `src/book-engine/qbject/`.

## Arquitetura

- `src/book-engine/qbject/flipbook.ts` coordena cena, câmara, luzes, páginas, interação e movimento do livro.
- `src/book-engine/qbject/page.ts` constrói a geometria e a deformação das folhas durante a viragem.
- `src/book-engine/render-pages.ts` compõe localmente as texturas de capa, atlas, índice, reinos e capítulos; associa áreas clicáveis a IDs estáveis.
- `src/BookEngineStage.tsx` liga o motor Three.js ao ciclo de vida do React, estados da aplicação e controles de abertura.
- `src/model.ts`, `src/storage.ts` e `src/App.tsx` mantêm entidades, editor, IndexedDB, fronteiras e pacotes de cópia de segurança.

O GLB fornecido é um único objeto sem articulações de capa. A sua textura local fornece a arte da capa; a geometria articulada do motor Qbject continua a controlar a abertura e as folhas. Para trocar a arte, substitui `src/assets/models/eudorya-cover-atlas.jpg` e ajusta o recorte no início de `drawCover()` em `render-pages.ts`.

## Desenvolvimento

Requer Node.js 20.19+ ou 22.12+.

```bash
npm install
npm run dev
```

O servidor abre em `http://127.0.0.1:5173`. Para compilar e servir a versão local de produção:

```bash
npm run build
npm run preview
```

## Conteúdo e dados

As entidades, capítulos, imagens e fronteiras ficam no IndexedDB do navegador. O editor de capítulos aceita texto rico; as páginas do livro podem incluir ilustrações, um fundo de imagem e as disposições Clássica e Ilustrada. O mapa atravessa as duas páginas do atlas; as áreas que recebem fronteiras só aparecem depois de as desenhares e associares a um reino. A marcação de demonstração não representa território oficial.

Usa **Backups e importação → Exportar pacote .eudorya** para guardar uma cópia portátil. O pacote contém manifesto versionado, conteúdo, regiões e blobs de imagem. A importação valida as referências e cria uma cópia local antes de substituir os dados atuais.
