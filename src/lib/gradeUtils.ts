/**
 * Utilities for grade calculations and formatting
 */

/**
 * Gets the appropriate color class for a grade based on its normalized value
 */
export function getGradeColorClass(grade: number, scale: number): string {
  if (isNaN(grade)) return 'bg-gray-100 text-gray-700';
  
  const normalizedGrade = (grade / scale) * 20;
  
  if (normalizedGrade >= 16) return 'bg-emerald-50 text-emerald-700 font-semibold';
  if (normalizedGrade >= 14) return 'bg-green-50 text-green-700';
  if (normalizedGrade >= 12) return 'bg-lime-50 text-lime-700';
  if (normalizedGrade >= 10) return 'bg-yellow-50 text-yellow-700';
  if (normalizedGrade >= 8) return 'bg-orange-50 text-orange-700';
  return 'bg-red-50 text-red-700';
}

/**
 * Gets the appropriate color class for an average
 */
export function getAverageColorClass(average: number): string {
  if (isNaN(average)) return 'bg-gray-100 text-gray-700';
  
  if (average >= 16) return 'bg-emerald-100 text-emerald-800 font-semibold';
  if (average >= 14) return 'bg-green-100 text-green-800';
  if (average >= 12) return 'bg-lime-100 text-lime-800';
  if (average >= 10) return 'bg-yellow-100 text-yellow-800';
  if (average >= 8) return 'bg-orange-100 text-orange-800';
  return 'bg-red-100 text-red-800';
}

/**
 * Gets the appropriate color class for evolution text
 */
export function getEvolutionColorClass(evolutionText: string): string {
  if (!evolutionText || evolutionText === 'N/A') return 'text-gray-600';
  if (evolutionText.includes('progrès')) return 'text-emerald-600';
  if (evolutionText.includes('baisse')) return 'text-red-600';
  return 'text-gray-600';
}

/**
 * Formats a number for display, handling NaN and replacing dots with commas
 */
export function formatNumber(value: number | string): string {
  if (typeof value === 'string') return value;
  return isNaN(value) ? 'N/A' : value.toFixed(2).replace('.', ',');
}