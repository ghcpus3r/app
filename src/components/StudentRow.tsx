import React from 'react';
import { getGradeColorClass, getAverageColorClass, getEvolutionColorClass, formatNumber } from '../lib/gradeUtils';

interface StudentRowProps {
  student: {
    name: string;
    grades: (number | string)[];
    participation: string;
    additionalComment: string;
    previousAverages: number[];
  };
  scales: number[];
  index: number;
  average: number;
  standardDeviation: string;
  regularity: string;
  averageComment: string;
  evolution: React.ReactNode;
  onParticipationChange: (value: string) => void;
  onAdditionalCommentChange: (value: string) => void;
}

export function StudentRow({
  student,
  scales,
  index,
  average,
  standardDeviation,
  regularity,
  averageComment,
  evolution,
  onParticipationChange,
  onAdditionalCommentChange
}: StudentRowProps) {
  return (
    <tr className="hover:bg-gray-50 transition-colors">
      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-gray-900 bg-white sticky left-0 border-r border-gray-200 shadow-sm">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 flex items-center justify-center rounded-full bg-indigo-50 text-indigo-700 font-semibold">
            {index + 1}
          </div>
          <span>{student.name}</span>
        </div>
      </td>
      {student.grades.map((grade, gradeIndex) => (
        <td key={gradeIndex} className="px-6 py-4 whitespace-nowrap text-sm">
          {typeof grade === 'string' ? (
            <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-600">
              {grade}
            </span>
          ) : (
            <span className={`inline-flex items-center px-2.5 py-1 rounded-md ${getGradeColorClass(grade, scales[gradeIndex])}`}>
              {formatNumber(grade)}
              {scales[gradeIndex] !== 20 && (
                <span className="text-gray-500 ml-1 text-xs">
                  ({formatNumber((grade / scales[gradeIndex]) * 20)}/20)
                </span>
              )}
            </span>
          )}
        </td>
      ))}
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <span className={`inline-flex items-center px-2.5 py-1 rounded-md ${getAverageColorClass(average)}`}>
          {formatNumber(average)}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
        <span className={`inline-flex items-center px-2.5 py-1 rounded-md ${getAverageColorClass(average)}`}>
          {averageComment || 'N/A'}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <span className={`inline-flex items-center ${getEvolutionColorClass(evolution as string)}`}>
          {evolution || 'N/A'}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-gray-50 text-gray-700">
          {standardDeviation || 'N/A'}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <span className="text-orange-600">
          {regularity || 'N/A'}
        </span>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <select
          className="block w-full rounded-lg border-gray-200 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 transition-all text-sm"
          value={student.participation}
          onChange={(e) => onParticipationChange(e.target.value)}
        >
          <option value="">Sélectionner...</option>
          <option value="Participation inexistante">Participation inexistante</option>
          <option value="Participation insuffisante">Participation insuffisante</option>
          <option value="Doit s'investir davantage">Doit s'investir davantage</option>
          <option value="Fait des efforts">Fait des efforts</option>
          <option value="Participation correcte">Participation correcte</option>
          <option value="Bonne participation">Bonne participation</option>
          <option value="Participation active">Participation active</option>
          <option value="Très bonne participation">Très bonne participation</option>
          <option value="Excellente participation">Excellente participation</option>
        </select>
      </td>
      <td className="px-6 py-4 whitespace-nowrap text-sm">
        <input
          type="text"
          className="w-full rounded-lg border-gray-200 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 transition-all text-sm"
          value={student.additionalComment}
          onChange={(e) => onAdditionalCommentChange(e.target.value)}
          placeholder="Remarque supplémentaire"
        />
      </td>
    </tr>
  );
}