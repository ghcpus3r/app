# Analyse de nettoyage du projet

## 1. Code mort identifié

### Variables et imports inutilisés
- `src/App.tsx` : Import `FileText` non utilisé
- `src/components/AppreciationDialog.tsx` : Variable `saveError` définie mais peu utilisée
- `src/lib/auth.ts` : Import circulaire `getCurrentSession` dans sa propre définition

### Fonctions potentiellement inutilisées
- `src/lib/utils.ts` : Fonction `mean()` - vérifier si elle est utilisée ailleurs
- `src/components/GradeTable.tsx` : Composant `Tooltip` défini mais pourrait être externalisé

## 2. Duplications détectées

### Logique de nettoyage de texte (CRITIQUE)
**Localisation** : `supabase/functions/generate-appreciation/providerRegistry.ts`
**Problème** : Le même code de nettoyage d'appréciation est répété 5 fois identiquement dans chaque provider :

```typescript
// Répété dans gemini, cohere, huggingface, groq, openai
appreciation = appreciation
  .replace(/^(?:Voici l'appréciation|Appréciation|Voici).*?:/i, '')
  .replace(/^\*\*.*?\*\*\s*/, '')
  .trim();

if (appreciation.length > 0) {
  appreciation = appreciation.charAt(0).toUpperCase() + appreciation.slice(1);
}

if (appreciation.length > 0 && !/[.!?]$/.test(appreciation)) {
  appreciation += '.';
}
```

### Gestion d'erreurs répétée
**Localisation** : Fonctions Supabase Edge
**Problème** : Headers CORS et gestion d'erreurs similaires dans chaque fonction

### Logique de formatage des noms
**Localisation** : `src/App.tsx` et `src/components/StudentRow.tsx`
**Problème** : Fonction `formatName` dupliquée avec logique identique

## 3. Dépendances inutiles dans package.json

### Potentiellement inutilisées
- `@types/pg` : Pas d'utilisation directe de PostgreSQL dans le code client
- `dotenv` : Vite gère les variables d'environnement nativement
- `class-variance-authority` : Utilisé uniquement dans `cn()` mais pourrait être simplifié

## 4. Fichiers de configuration

### Migrations SQL
- Plusieurs migrations avec des noms peu descriptifs
- Pas de problème majeur détecté, mais nommage pourrait être amélioré

## 5. Problèmes d'accessibilité détectés

- Manque d'`aria-label` sur plusieurs boutons
- Navigation clavier limitée dans les dialogs
- Contraste des couleurs à vérifier

## 6. Optimisations React manquées

- Calculs coûteux non mémorisés dans `App.tsx`
- Re-renders inutiles dans `GradeTable`
- Fonctions recréées à chaque render

## Plan de migration étape par étape

### Étape 1 : Nettoyage des imports et code mort
1. Supprimer les imports inutilisés
2. Nettoyer les variables non utilisées
3. Vérifier et supprimer les fonctions orphelines

### Étape 2 : Factorisation des duplications critiques
1. Créer `src/lib/textUtils.ts` pour la logique de nettoyage d'appréciation
2. Créer `src/lib/nameUtils.ts` pour la logique de formatage des noms
3. Créer `src/lib/corsUtils.ts` pour les headers CORS

### Étape 3 : Optimisations React
1. Ajouter `useMemo` et `useCallback` où nécessaire
2. Optimiser les re-renders avec `React.memo`

### Étape 4 : Amélioration de l'accessibilité
1. Ajouter les attributs ARIA manquants
2. Améliorer la navigation clavier

### Étape 5 : Nettoyage des dépendances
1. Supprimer les dépendances inutilisées
2. Vérifier les versions et mettre à jour si nécessaire