import React, { useState } from 'react';
import { GradeHeader } from './GradeHeader';
import { StudentRow } from './StudentRow';
import { Info } from 'lucide-react';
import { Tooltip } from './ui/Tooltip';

interface Student {
  name: string;
  grades: (number | string)[];
  participation: string;
  additionalComment: string;
  previousAverages: number[];
}

interface GradeTableProps {
  students: Student[];
  scales: number[];
  coefficients: number[];
  useAutoRegularity: boolean;
  onScaleChange: (index: number, value: number) => void;
  onCoefficientChange: (index: number, value: number) => void;
  onManualIrregularChange: (index: number, value: boolean) => void;
  onParticipationChange: (index: number, value: string) => void;
  onAdditionalCommentChange: (index: number, value: string) => void;
  calculateAverage: (grades: (number | string)[]) => string;
  calculateStandardDeviation: (grades: (number | string)[]) => string;
  evaluateRegularity: (grades: (number | string)[]) => string;
  evaluateAverageComment: (avg: number) => string;
  getEvolution: (newAvg: number, prevAvgs: number[]) => React.ReactNode;
}

export function GradeTable({
  students,
  scales,
  coefficients,
  useAutoRegularity,
  onScaleChange,
  onCoefficientChange,
  onManualIrregularChange,
  onParticipationChange,
  onAdditionalCommentChange,
  calculateAverage,
  calculateStandardDeviation,
  evaluateRegularity,
  evaluateAverageComment,
  getEvolution,
}: GradeTableProps) {
  return (
    <div className="bg-white shadow-lg rounded-xl overflow-hidden border border-gray-200">
      <div className="px-6 py-4 bg-gradient-to-r from-indigo-50 to-white border-b border-gray-200">
        <div className="flex justify-between items-center">
          <h3 className="text-lg font-semibold text-gray-900 flex items-center space-x-2">
            <span>Tableau des résultats</span>
            <span className="text-sm text-gray-500 font-normal">
              ({students.length} élèves)
            </span>
          </h3>
        </div>
      </div>
      <div className="relative">
        <div className="overflow-x-auto" style={{ maxHeight: 'calc(100vh - 300px)' }}>
          <div className="inline-block min-w-full">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="sticky top-0 z-20">
                <tr className="bg-gray-50">
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky left-0 z-30 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                    Élève
                  </th>
                  {students[0]?.grades.map((_, index) => (
                    <GradeHeader
                      key={index}
                      index={index}
                      scale={scales[index]}
                      coefficient={coefficients[index]}
                      onScaleChange={(value) => onScaleChange(index, value)}
                      onCoefficientChange={(value) => onCoefficientChange(index, value)}
                    />
                  ))}
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky top-0">
                    <span className="text-indigo-600">Moyenne</span>
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky top-0">
                    <span className="text-indigo-600">Commentaire</span>
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky top-0">
                    <span className="text-indigo-600">Évolution</span>
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky top-0">
                    <span className="text-indigo-600">Écart-type</span>
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky top-0">
                    <div className="flex flex-col items-start gap-2">
                      <span className="text-indigo-600">Régularité</span>
                      <div className="flex items-center gap-2">
                        <div className="relative flex items-center">
                          <input
                            type="checkbox"
                            id="useAutoRegularity"
                            className="rounded border-gray-300 text-indigo-600 shadow-sm focus:border-indigo-300 focus:ring focus:ring-indigo-200 focus:ring-opacity-50"
                            checked={useAutoRegularity}
                            onChange={(e) => onManualIrregularChange(-1, e.target.checked)}
                          />
                          <label htmlFor="useAutoRegularity" className="ml-2 text-xs text-gray-600">
                            Calcul auto
                          </label>
                          <Tooltip
                            label={
                              <div className="text-sm text-gray-600 leading-relaxed space-y-2">
                                <p>
                                  Cette option permet d'activer ou de désactiver le calcul automatique de la régularité des résultats.
                                </p>
                                <p>
                                  Lorsqu'elle est activée, le système analyse l'écart des notes par rapport à la moyenne pour détecter les résultats irréguliers.
                                </p>
                              </div>
                            }
                          >
                            <Info className="h-4 w-4 text-gray-400 cursor-help ml-1" />
                          </Tooltip>
                        </div>
                      </div>
                    </div>
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky top-0">
                    <span className="text-indigo-600">Participation</span>
                  </th>
                  <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200 sticky top-0">
                    <span className="text-indigo-600">Remarque</span>
                  </th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {students.map((student, index) => {
                  const average = parseFloat(calculateAverage(student.grades));
                  return (
                    <StudentRow
                      key={index}
                      student={student}
                      scales={scales}
                      index={index}
                      average={average}
                      standardDeviation={calculateStandardDeviation(student.grades)}
                      regularity={useAutoRegularity ? evaluateRegularity(student.grades) : ''}
                      averageComment={!isNaN(average) ? evaluateAverageComment(average) : ''}
                      evolution={!isNaN(average) ? getEvolution(average, student.previousAverages) : ''}
                      onParticipationChange={(value) => onParticipationChange(index, value)}
                      onAdditionalCommentChange={(value) => onAdditionalCommentChange(index, value)}
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}