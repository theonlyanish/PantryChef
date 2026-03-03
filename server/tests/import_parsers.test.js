import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseRecipeFromHtmlFallback,
  parseRecipeFromJsonLd,
  parseRecipeFromPaste
} from '../lib/import_parsers.js';

test('parseRecipeFromJsonLd extracts structured recipe', () => {
  const html = `
    <html>
      <head><title>Example</title></head>
      <body>
        <script type="application/ld+json">
          {
            "@context": "https://schema.org",
            "@type": "Recipe",
            "name": "Tomato Pasta",
            "description": "Simple pasta",
            "recipeIngredient": ["200 g pasta", "2 tomatoes"],
            "recipeInstructions": ["Boil pasta", "Add tomatoes"],
            "totalTime": "PT20M"
          }
        </script>
      </body>
    </html>
  `;

  const parsed = parseRecipeFromJsonLd(html, 'https://example.com/pasta');
  assert.equal(parsed.title, 'Tomato Pasta');
  assert.equal(parsed.ingredients.length, 2);
  assert.equal(parsed.steps.length, 2);
  assert.equal(parsed.total_time_seconds, 1200);
});

test('parseRecipeFromHtmlFallback returns warnings for weak input', () => {
  const html = '<html><head><title>No Structured Recipe</title></head><body><p>Hello world</p></body></html>';
  const parsed = parseRecipeFromHtmlFallback(html, 'https://example.com');
  assert.equal(Array.isArray(parsed.warnings), true);
});

test('parseRecipeFromPaste splits ingredients and steps', () => {
  const text = `
Pancakes
Ingredients
1 cup flour
1 egg
Instructions
Mix ingredients
Cook on pan
  `;

  const parsed = parseRecipeFromPaste(text);
  assert.equal(parsed.title, 'Pancakes');
  assert.equal(parsed.ingredients.length >= 2, true);
  assert.equal(parsed.steps.length >= 2, true);
});
