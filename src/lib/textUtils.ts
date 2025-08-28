/**
 * Utilities for text processing and cleaning
 */

/**
 * Cleans and formats AI-generated appreciation text
 * Removes common prefixes, ensures proper capitalization and punctuation
 */
export function cleanAppreciationText(text: string): string {
  if (!text || typeof text !== 'string') {
    return "Appréciation non générée correctement.";
  }

  let appreciation = text.trim();
  
  // Remove common AI prefixes
  appreciation = appreciation
    .replace(/^(?:Voici l'appréciation|Appréciation|Voici).*?:/i, '')
    .replace(/^\*\*.*?\*\*\s*/, '')
    .trim();
  
  // Ensure it starts with a capital letter
  if (appreciation.length > 0) {
    appreciation = appreciation.charAt(0).toUpperCase() + appreciation.slice(1);
  }
  
  // Ensure it ends with proper punctuation
  if (appreciation.length > 0 && !/[.!?]$/.test(appreciation)) {
    appreciation += '.';
  }
  
  return appreciation || "Appréciation non générée correctement.";
}

/**
 * Normalizes text for comparison (removes accents, converts to lowercase)
 */
export function normalizeText(text: string): string {
  return text.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // Remove accents
    .trim();
}

/**
 * Truncates text to a maximum length with ellipsis
 */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength - 3) + '...';
}