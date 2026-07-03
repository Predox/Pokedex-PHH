# Pokedex PHH

Pokedex interativa feita com React, TypeScript e Vite. O app consome dados da PokeAPI, exibe detalhes dos Pokemon, inclui sistema de batalha com progresso salvo no navegador, inventario, campanha e uma pagina de mapa com zoom por tiles Deep Zoom.

## Funcionalidades

- Catalogo de Pokemon com cards, detalhes e filtros visuais.
- Sistema de batalha com ataques, dano, experiencia e progresso individual por Pokemon.
- Inventario e campanha salvos localmente.
- Mapa do mundo em tela cheia usando OpenSeadragon.
- Testes unitarios com Vitest e smoke test com Playwright.

## Tecnologias

- React 19
- TypeScript
- Vite
- React Router
- Vitest
- Playwright
- OpenSeadragon
- Sharp

## Requisitos

- Node.js 20 ou superior
- npm

## Como rodar

Instale as dependencias:

```bash
npm install
```

Inicie o ambiente de desenvolvimento:

```bash
npm run dev
```

Depois abra a URL exibida pelo Vite no terminal.

## Scripts

```bash
npm run dev
```

Roda o projeto em modo desenvolvimento.

```bash
npm run build
```

Executa typecheck e gera a build de producao.

```bash
npm run lint
```

Executa o ESLint.

```bash
npm run test
```

Executa os testes unitarios.

```bash
npm run test:e2e
```

Executa os testes end-to-end com Playwright.

## Mapa do mundo

A pagina `/world-map` usa tiles Deep Zoom para evitar carregar o mapa completo de uma vez.

1. Coloque a imagem original em `public/fullmap.png`.
2. Gere os tiles:

```bash
npm run map:tiles
```

Esse comando cria:

- `public/worldmap/fullmap.dzi`
- `public/worldmap/fullmap_files/`

O arquivo `public/fullmap.png` e os tiles gerados ficam fora do Git por padrao porque sao assets grandes. Se quiser versionar o mapa no GitHub, use Git LFS ou publique o arquivo como asset externo e ajuste o fluxo de deploy.

## Testes antes de publicar

Antes de subir alteracoes para o GitHub, rode:

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

## Licenca

Este projeto ainda nao possui uma licenca definida.
