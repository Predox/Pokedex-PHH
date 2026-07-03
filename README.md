# Pokedex PHH

Pokedex interativa feita com React, TypeScript e Vite. O app consome dados da PokeAPI, exibe detalhes dos Pokemon e inclui sistema de batalha com progresso salvo no navegador, inventario e campanha.

## Funcionalidades

- Catalogo de Pokemon com cards, detalhes e filtros visuais.
- Sistema de batalha com ataques, dano, experiencia e progresso individual por Pokemon.
- Inventario e campanha salvos localmente.
- Testes unitarios com Vitest e smoke test com Playwright.

## Tecnologias

- React 19
- TypeScript
- Vite
- React Router
- Vitest
- Playwright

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
