import React, { useState } from 'react';

interface GradeHeaderProps {
  index: number;
  scale: number;
  coefficient: number;
  onScaleChange: (value: number) => void;
  onCoefficientChange: (value: number) => void;
}

export function GradeHeader({ 
  index, 
  scale, 
  coefficient, 
  onScaleChange, 
  onCoefficientChange 
}: GradeHeaderProps) {
  const [scaleInput, setScaleInput] = useState(scale.toString());
  const [coeffInput, setCoeffInput] = useState(coefficient.toString());

  const handleScaleChange = (value: string) => {
    setScaleInput(value);
    if (value === '') {
      onScaleChange(0);
    } else if (/^\d*\.?\d*$/.test(value)) {
      const numValue = parseFloat(value);
      if (!isNaN(numValue)) {
        onScaleChange(numValue);
      }
    }
  };

  const handleCoeffChange = (value: string) => {
    setCoeffInput(value);
    if (value === '') {
      onCoefficientChange(0);
    } else if (/^\d*[.,]?\d*$/.test(value)) {
      const numValue = parseFloat(value.replace(',', '.'));
      if (!isNaN(numValue)) {
        onCoefficientChange(Math.max(0.5, numValue));
      }
    }
  };

  return (
    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider bg-gray-50 border-b border-gray-200">
      <div className="flex items-center space-x-2">
        <div className="p-1.5 bg-indigo-50 rounded text-indigo-700 font-medium">
          Note {index + 1}
        </div>
      </div>
      <div className="mt-3 space-y-2">
        <div className="flex items-center space-x-2">
          <span className="text-gray-400 text-xs font-medium">Échelle:</span>
          <input
            type="text"
            className="w-20 rounded-md border-gray-200 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 transition-all sm:text-sm bg-white"
            value={scaleInput}
            onChange={(e) => handleScaleChange(e.target.value)}
            placeholder="Échelle"
          />
        </div>
        <div className="flex items-center space-x-2">
          <span className="text-gray-400 text-xs font-medium">Coeff:</span>
          <input
            type="text"
            className="w-20 rounded-md border-gray-200 shadow-sm focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 transition-all sm:text-sm bg-white"
            value={coeffInput}
            onChange={(e) => handleCoeffChange(e.target.value)}
            placeholder="Coeff"
          />
        </div>
      </div>
    </th>
  );
}