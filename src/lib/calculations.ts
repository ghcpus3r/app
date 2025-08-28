import { mean } from './utils'; // ✅ doit fonctionner

export function calculateAverage(grades: (number | string)[], scales?: number[], coefficients?: number[]): string {
  const numericGrades = grades.map((grade, i) => {
    if (typeof grade === 'string') {
      if (grade === 'ABS' || grade === 'NE') return null;
      return 0;
    }
    const scale = scales?.[i] || 20;
    const coeff = coefficients?.[i] || 1;
    return (grade * 20 / scale) * coeff;
  }).filter((g): g is number => g !== null);

  if (numericGrades.length === 0) return '';

  const totalCoeff = coefficients?.reduce((sum, c, i) => {
    if (typeof grades[i] === 'number') return sum + c;
    return sum;
  }, 0) || numericGrades.length;

  const average = numericGrades.reduce((sum, grade) => sum + grade, 0) / totalCoeff;
  return average.toFixed(2);
}

export function calculateStandardDeviation(grades: (number | string)[]): string {
  const numericGrades = grades.filter((grade): grade is number => typeof grade === 'number');
  
  if (numericGrades.length === 0) return '';
  
  const avg = mean(numericGrades);
  const squareDiffs = numericGrades.map(grade => Math.pow(grade - avg, 2));
  const avgSquareDiff = mean(squareDiffs);
  const stdDev = Math.sqrt(avgSquareDiff);
  
  return stdDev.toFixed(2);
}

export function evaluateAverageComment(average: string): string {
  if (!average) return '';
  const avg = parseFloat(average);
  if (isNaN(avg)) return '';

  if (avg >= 18) return 'Excellent';
  if (avg >= 16) return 'Très bien';
  if (avg >= 14) return 'Bien';
  if (avg >= 12) return 'Assez bien';
  if (avg >= 10) return 'Passable';
  if (avg >= 8) return 'Insuffisant';
  return 'Très insuffisant';
}

export function evaluateRegularity(grades: (number | string)[], scales?: number[], coefficients?: number[]): string {
  const numericGrades = grades.filter((grade): grade is number => typeof grade === 'number');
  
  if (numericGrades.length < 2) return '';
  
  const stdDev = parseFloat(calculateStandardDeviation(grades));
  const avg = parseFloat(calculateAverage(grades, scales, coefficients));
  
  if (isNaN(stdDev) || isNaN(avg)) return '';
  
  const variationCoeff = (stdDev / avg) * 100;
  
  if (variationCoeff > 25) return 'Résultats irréguliers';
  return '';
}

export function getEvolution(newAvg: number, prevAvgs: number[]): string {
  if (prevAvgs.length === 0) return 'N/A';
  
  const prevAvg = mean(prevAvgs);
  const diff = newAvg - prevAvg;
  const absDiff = Math.abs(diff);
  const trend = diff > 0 ? 'En hausse' : 'En baisse';
  return trend;
}