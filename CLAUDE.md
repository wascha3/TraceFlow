# TraceFlow — Règles de développement

## Tests obligatoires

**Pour chaque nouvelle fonctionnalité ajoutée, il faut systématiquement ajouter les tests correspondants.**

### Où écrire les tests

Les tests se trouvent dans `src/test/`. Structure :

```
src/test/
  ├── assertionRunner.test.ts         ← tests unitaires services/assertionRunner.ts
  ├── responseAssertionRunner.test.ts ← tests unitaires services/responseAssertionRunner.ts
  ├── envStore.test.ts                ← tests unitaires store/envStore.ts
  ├── requestStore.test.ts            ← tests unitaires store/requestStore.ts
  ├── ConsolePanel.test.tsx           ← tests unitaires components/ConsolePanel/
  ├── ResponsePanel.test.tsx          ← tests unitaires components/ResponsePanel/
  └── integration/
      ├── collectionRunner.integration.test.ts   ← pipeline HTTP + assertions + traces
      ├── workspaceService.integration.test.ts   ← round-trip YAML save/load
      └── envResolution.integration.test.ts      ← résolution variables + requête complète
```

### Convention de nommage

- Test unitaire service/store → `NomDuFichier.test.ts`
- Test unitaire composant React → `NomDuComposant.test.tsx`
- Test d'intégration → `NomDuModule.integration.test.ts` dans `integration/`

### Ce qu'il faut tester pour chaque feature

| Type de feature | Tests unitaires requis | Tests d'intégration requis |
|---|---|---|
| Nouvelle fonction dans un service | Cas nominaux + edge cases | Si elle interagit avec d'autres services/stores |
| Nouveau store / action de store | Actions, état initial, effets de bord | Si le store est utilisé dans un flux multi-modules |
| Nouveau composant UI | Render, interactions, états (vide/loading/erreur) | — |
| Nouveau opérateur d'assertion | Test pass + fail dans `assertionRunner.test.ts` | Test dans `collectionRunner.integration.test.ts` |
| Nouvelle source de réponse | Test dans `responseAssertionRunner.test.ts` | Test dans `collectionRunner.integration.test.ts` |
| Nouvelle auth type | — | Test dans `collectionRunner.integration.test.ts` (auth section) |
| Nouveau type de body | — | Test dans `collectionRunner.integration.test.ts` |
| Modification workspace service | Test unitaire save/load | Mettre à jour `workspaceService.integration.test.ts` (round-trip) |
| Nouvelle variable d'env | Test dans `envStore.test.ts` | Mettre à jour `envResolution.integration.test.ts` |

### Règle d'or pour les tests d'intégration

> Si une feature touche **plusieurs modules ensemble** (ex: collectionRunner appelle assertionRunner qui lit traceStore), il faut un test d'intégration qui vérifie le flux de bout en bout, pas juste les pièces séparément.

### Lancer les tests

```bash
npm test           # one-shot
npm run test:watch # watch mode (dev)
```

### Mocks Tauri

Les modules Tauri sont mockés via des aliases dans `vitest.config.ts` :
- `@tauri-apps/api/core` → `src/test/mocks/tauri-core.ts`
- `@tauri-apps/api/event` → `src/test/mocks/tauri-event.ts`
- `@tauri-apps/plugin-dialog` → `src/test/mocks/tauri-dialog.ts`
- `@tauri-apps/plugin-fs` → `src/test/mocks/tauri-fs.ts`
- `@tauri-apps/plugin-opener` → `src/test/mocks/tauri-opener.ts`

Si un service/store utilise Tauri, il faut le mocker dans le test avec `vi.mock("../services/...")`.

## Stack technique

- **Frontend** : React 19 + TypeScript + Vite + Tailwind CSS v4
- **Desktop** : Tauri v2 (Rust backend)
- **State** : Zustand 5
- **Tests** : Vitest + React Testing Library + jsdom
- **HTTP** : axios
- **Traces** : OTLP/HTTP sur port 4318 + Jaeger/Tempo pull
